#!/bin/sh
# Backup diário do banco, criptografia dos dados clínicos já vem do app. Guarde cópias fora da VPS também.
set -e
mkdir -p /var/backups/aurora
pg_dump -U aurora -h 127.0.0.1 aurora | gzip > /var/backups/aurora/aurora-$(date +%F).sql.gz
find /var/backups/aurora -name '*.sql.gz' -mtime +14 -delete
