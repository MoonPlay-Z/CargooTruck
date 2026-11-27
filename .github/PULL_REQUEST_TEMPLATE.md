## Qué cambia y por qué
## Checklist
- [ ] Tipo: feat/fix/docs/refactor/chore
- [ ] Idioma: código EN, comentarios/tests/docs ES; constantes dominio ES
- [ ] Sin `.env`/secretos/`node_modules`/dist/APK/local.properties
- [ ] `typecheck` + `lint` + `test` (unit/integration según aplique) OK
- [ ] Migración nueva numerada si cambia schema (no editar aplicadas)
- [ ] `runInTransaction()` + Outbox; sin HTTP en transacción
- [ ] Money `NUMERIC(14,2)`/céntimos; no floats
- [ ] Clean Architecture/DDD; sin `any`; sin importar `infrastructure` desde `application`
- [ ] Sin atajos; reporto qué NO se verificó
## Verificación
