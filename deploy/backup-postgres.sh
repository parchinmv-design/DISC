#!/bin/sh
set -eu
# Installed as root-owned /usr/local/lib/xid/backup-postgres.sh; run as postgres.
# No passwords on the command line: local peer authentication and a private backup directory.
umask 077
backup_dir=/var/lib/xid/backups
mkdir -p "$backup_dir"
backup_file="$backup_dir/xid-$(date -u +%Y%m%dT%H%M%SZ).dump"
temporary_file="$backup_file.partial"
trap 'rm -f -- "$temporary_file"' EXIT HUP INT TERM
pg_dump --format=custom --file="$temporary_file" xid
pg_restore --list "$temporary_file" >/dev/null
mv -- "$temporary_file" "$backup_file"
# This script retains backups. Configure retention only after off-server copies are verified.
printf 'Created %s\n' "$backup_file"
