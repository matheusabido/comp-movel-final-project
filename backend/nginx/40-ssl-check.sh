#!/bin/sh
# Roda no entrypoint do nginx, depois do envsubst dos templates.
# Sem certificado ainda (1ª subida), sobe só HTTP para o certbot conseguir validar.
if [ ! -f "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" ]; then
    echo "[ssl-check] sem certificado para ${DOMAIN}: subindo só HTTP"
    rm -f /etc/nginx/conf.d/https.conf
fi
