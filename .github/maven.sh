#!/usr/bin/env bash
# Roda o Maven e tenta de novo só quando o erro é de download: erro de teste ou de compilação para na hora.
# Uso: maven.sh test | maven.sh package -DskipTests
tentativas=4
for i in $(seq 1 "$tentativas"); do
  saida=$(bash "${MVNW:-backend/mvnw}" -B -q -f backend/pom.xml "$@" 2>&1); codigo=$?
  printf '%s\n' "$saida"
  [ "$codigo" -eq 0 ] && exit 0
  grep -q "Could not transfer artifact\|could not be resolved" <<< "$saida" || exit "$codigo"
  if [ "$i" -lt "$tentativas" ]; then
    espera=$((i * ${ESPERA:-30}))
    echo "Maven: download recusado (tentativa $i de $tentativas); nova tentativa em ${espera}s"
    sleep "$espera"
  fi
done
echo "::error::O Maven não conseguiu baixar as peças em $tentativas tentativas"
exit 1
