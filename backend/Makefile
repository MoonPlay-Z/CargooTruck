.PHONY: up start stop restart down build status urls logs backend-logs frontend-logs \
	migrate typecheck lint test test-unit test-integration help

up:
	docker compose up -d --build
	@$(MAKE) urls

start:
	docker compose start
	@$(MAKE) urls

stop:
	docker compose stop

restart:
	docker compose restart backend frontend
	@$(MAKE) urls

down:
	docker compose down

build:
	docker compose build

status:
	docker compose ps

urls:
	@echo "Web: http://localhost:5173"
	@echo "API: http://localhost:3000"
	@echo "Salud API: http://localhost:3000/health"

logs:
	docker compose logs -f

backend-logs:
	docker compose logs -f backend

frontend-logs:
	docker compose logs -f frontend

migrate:
	docker compose run --rm migrate

typecheck:
	npm run typecheck

lint:
	npm run lint

test:
	npm test

test-unit:
	npm run test:unit

test-integration:
	npm run test:integration

help:
	@echo "Comandos disponibles:"
	@echo "  make up               Construye e inicia todos los servicios Docker"
	@echo "  make start            Inicia servicios Docker ya creados"
	@echo "  make stop             Detiene los servicios sin eliminarlos"
	@echo "  make restart          Reinicia backend y frontend"
	@echo "  make down             Detiene y elimina contenedores (conserva volúmenes)"
	@echo "  make build            Construye las imágenes Docker"
	@echo "  make status           Muestra el estado de los servicios"
	@echo "  make urls             Muestra las direcciones locales"
	@echo "  make logs             Sigue los logs de todos los servicios"
	@echo "  make backend-logs     Sigue los logs del backend"
	@echo "  make frontend-logs    Sigue los logs del frontend"
	@echo "  make migrate          Ejecuta las migraciones de base de datos"
	@echo "  make typecheck        Ejecuta el chequeo de tipos del backend"
	@echo "  make lint             Ejecuta ESLint en el backend"
	@echo "  make test             Ejecuta todas las pruebas"
	@echo "  make test-unit        Ejecuta las pruebas unitarias"
	@echo "  make test-integration Ejecuta las pruebas de integración"
