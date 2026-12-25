// Command server runs the Kenshi API.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"kenshi/internal/agent"
	"kenshi/internal/app"
	"kenshi/internal/httpapi"
	"kenshi/internal/store"
)

func envOr(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

// describeTarget formats a safe, credential-free database target label for logs.
func describeTarget(dsn string) string {
	u, err := url.Parse(dsn)
	if err != nil || u.Host == "" {
		return "UNKNOWN POSTGRES"
	}
	host := u.Hostname()
	db := strings.TrimPrefix(u.Path, "/")
	if db == "" {
		db = "default"
	}
	kind := "REMOTE POSTGRES"
	switch {
	case strings.Contains(host, "neon.tech"):
		kind = "NEON REMOTE"
	case host == "127.0.0.1" || host == "localhost" || host == "postgres":
		kind = "LOCAL POSTGRES"
	}
	return fmt.Sprintf("%s (%s/%s)", kind, u.Host, db)
}

func main() {
	port := flag.String("port", envOr("PORT", "8080"), "port HTTP")
	dsn := flag.String("dsn", envOr("KENSHI_DATABASE_URL", store.DefaultDSN), "DSN PostgreSQL")
	seed := flag.Bool("seed", false, "isi data demo jika basis data masih kosong")
	flag.Parse()

	llm := agent.NewLLM(
		envOr("KENSHI_LLM_BASE_URL", "https://api.openai.com/v1"),
		os.Getenv("KENSHI_LLM_API_KEY"),
		envOr("KENSHI_LLM_MODEL", "gpt-4o-mini"),
	)
	a, err := app.Open(*dsn, app.WithLLM(llm))
	if err != nil {
		log.Fatalf("buka basis data: %v", err)
	}
	defer a.Close()

	artStore := "local:" + envOr("KENSHI_ARTIFACT_DIR", os.TempDir()+"/kenshi-artifacts")
	if b := strings.TrimSpace(os.Getenv("KENSHI_GCS_BUCKET")); b != "" {
		artStore = "gcs:" + b
	}
	log.Printf("=== KENSHI API TARGET: %s | seed=%v | artifacts=%s ===", describeTarget(*dsn), *seed, artStore)

	if *seed {
		s, err := a.SeedDemo(context.Background())
		switch {
		case err == nil:
			log.Printf("seed selesai: %d dokumen, %d jurnal, %d draf menunggu, %d diposting, %d dibatalkan",
				s.Documents, s.Journals, s.Pending, s.Posted, s.Reversed)
		case errors.Is(err, app.ErrAlreadySeeded):
			log.Printf("seed dilewati: %v", err)
		default:
			log.Fatalf("seed: %v", err)
		}
	}
	if err := a.BackfillSeedArtifacts(context.Background()); err != nil {
		log.Printf("peringatan backfill artefak: %v", err)
	}
	if llm != nil {
		log.Printf("LLM aktif: model=%s base=%s", llm.Model, llm.BaseURL)
	} else {
		log.Printf("LLM tidak dikonfigurasi (set KENSHI_LLM_API_KEY) — memakai aturan deterministik")
	}

	srv := &http.Server{
		Addr:              ":" + *port,
		Handler:           httpapi.New(a),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}
	go func() {
		log.Printf("Kenshi API mendengarkan di http://localhost:%s (PostgreSQL)", *port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}
