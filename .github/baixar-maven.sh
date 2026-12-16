#!/usr/bin/env bash
# Deixa o Maven pronto antes de compilar. Se já veio do cache, só confere; se o download falhar, tenta de novo.
# Uso: baixar-maven.sh [caminho do mvnw]
mvnw="${1:-backend/mvnw}"
tentativas=5
for i in $(seq 1 "$tentativas"); do
  if timeout 120 bash "$mvnw" --version; then exit 0; fi
  if [ "$i" -lt "$tentativas" ]; then
    espera=$((i * ${ESPERA:-10}))
    echo "Maven: tentativa $i de $tentativas falhou; nova tentativa em ${espera}s"
    sleep "$espera"
  fi
done
echo "::error::O Maven não baixou em $tentativas tentativas"
exit 1
