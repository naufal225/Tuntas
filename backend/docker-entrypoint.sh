#!/bin/sh
set -e

cd /var/www/html

mkdir -p \
    storage/app/public \
    storage/app/private \
    storage/framework/cache/data \
    storage/framework/sessions \
    storage/framework/views \
    storage/logs \
    bootstrap/cache

# Persist one APP_KEY across api/queue/scheduler containers without shipping a
# secret in the repository. Set APP_KEY explicitly to use your own key.
if [ -z "${APP_KEY:-}" ]; then
    key_file="storage/app/.app_key"

    if [ -s "$key_file" ]; then
        APP_KEY="$(cat "$key_file")"
    else
        APP_KEY="base64:$(php -r 'echo base64_encode(random_bytes(32));')"
        printf '%s' "$APP_KEY" > "$key_file"
    fi

    export APP_KEY
fi

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
    php artisan migrate --force
    php artisan storage:link >/dev/null 2>&1 || true

    has_users="$(php -r '
require "vendor/autoload.php";
$app = require "bootstrap/app.php";
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
echo \App\Models\User::query()->exists() ? "1" : "0";
' 2>/dev/null || echo 0)"

    if [ "$has_users" != "1" ]; then
        php artisan db:seed --force
    fi
fi

exec "$@"
