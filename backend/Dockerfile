# syntax=docker/dockerfile:1.7

# ---- build ---------------------------------------------------------------
FROM golang:1.27-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOOS=linux
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN go build -trimpath -ldflags="-s -w" -o /out/kenshi-server ./cmd/server \
 && go build -trimpath -ldflags="-s -w" -o /out/kenshi-seed ./cmd/seed

# ---- runtime -------------------------------------------------------------
FROM alpine:3.22 AS runtime
RUN addgroup -S -g 10001 kenshi \
 && adduser -S -u 10001 -G kenshi kenshi \
 && mkdir -p /data \
 && chown -R kenshi:kenshi /data
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /out/kenshi-server /app/kenshi-server
COPY --from=build /out/kenshi-seed /app/kenshi-seed
USER kenshi
ENV PORT=8080 \
    KENSHI_DB=/data/kenshi.db
EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1
ENTRYPOINT ["/app/kenshi-server"]
CMD ["-seed"]
