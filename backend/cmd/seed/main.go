// Command seed loads the fictional demo dataset into a fresh database.
package main

import (
	"context"
	"flag"
	"log"
	"os"
	"strings"

	"kenshi/internal/app"
	"kenshi/internal/store"
)

func envOr(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func main() {
	dsn := flag.String("dsn", envOr("KENSHI_DATABASE_URL", store.DefaultDSN), "DSN PostgreSQL")
	flag.Parse()

	a, err := app.Open(*dsn)
	if err != nil {
		log.Fatalf("buka basis data: %v", err)
	}
	defer a.Close()
	s, err := a.SeedDemo(context.Background())
	if err != nil {
		log.Fatalf("seed: %v", err)
	}
	log.Printf("Data demo dimuat ke PostgreSQL: %d dokumen, %d jurnal, %d draf menunggu persetujuan, %d diposting, %d dibatalkan",
		s.Documents, s.Journals, s.Pending, s.Posted, s.Reversed)
}
