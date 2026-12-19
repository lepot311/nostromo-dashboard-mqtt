#!/bin/sh
set -eu

# Docker creates bind-mounted directories as root, which hides the image's own ownership of /data.
# Fix ownership, then drop to the unprivileged node user for the actual process.
if [ "$(id -u)" = "0" ]; then
  chown -R node:node /data
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi
exec "$@"
