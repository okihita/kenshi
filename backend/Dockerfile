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
ARG TYPST_VERSION=0.15.1
RUN apk add --no-cache font-liberation font-dejavu curl xz \
 && arch="$(uname -m)" \
 && case "$arch" in x86_64) tarch="x86_64-unknown-linux-musl" ;; aarch64) tarch="aarch64-unknown-linux-musl" ;; *) echo "unsupported arch: $arch" >&2; exit 1 ;; esac \
 && curl -fsSL "https://github.com/typst/typst/releases/download/v${TYPST_VERSION}/typst-${tarch}.tar.xz" -o /tmp/typst.tar.xz \
 && tar -xJf /tmp/typst.tar.xz -C /tmp \
 && mv "/tmp/typst-${tarch}/typst" /usr/local/bin/typst \
 && chmod +x /usr/local/bin/typst \
 && rm -rf /tmp/typst.tar.xz "/tmp/typst-${tarch}" \
 && apk del curl xz \
 && addgroup -S -g 10001 kenshi \
 && adduser -S -u 10001 -G kenshi kenshi
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /out/kenshi-server /app/kenshi-server
COPY --from=build /out/kenshi-seed /app/kenshi-seed
USER kenshi
ENV PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1
ENTRYPOINT ["/app/kenshi-server"]
CMD ["-seed"]
