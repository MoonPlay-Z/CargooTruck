<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Login: sólo cédula/email + contraseña. El acceso con OpenStreetMap se retiró de `/login` (y de su callback); el siguiente paso es Google y Apple. No reintroducir botones OAuth sin backend y consentimiento.
- Pantallas operativas consultan `GET /operations/snapshot` vía `src/lib/operations.functions.ts` + `useLegacyOperations()` (`src/lib/live-data.ts`); `src/lib/mock.ts` queda sólo para catálogos y formateadores. Why: backend ya conectado; conservar las formas evita reescribir cada pantalla.
- Money previews use src/lib/money.ts (35% advance of net); backend values are authoritative. Why: frontend must not decide financial results.
- Role switcher in /app layout (src/lib/role.tsx) is demo-only; replace with JWT roles. Why: la sesión real ya llega por JWT en cookie HttpOnly (`getBackendSession`).
- 3D uses React Three Fiber, loaded lazily on ssr:false routes (src/components/app/Truck3D.tsx). Why: WebGL is browser-only.
- Backhaul matching preview lives in src/lib/routes.ts (pickup and drop on return path, in order, within free kg/m³). Why: one tested rule; backend stays authoritative.
- Live map: `LiveMap`/`MapPicker` intentan Google Maps JS y degradan a Leaflet + OpenStreetMap (`leaflet-loader.ts`, sin clave) cuando hay `RefererNotAllowedMapError`; Routes API v2 sigue en `src/lib/route.functions.ts` (server fn, claves en servidor). Why: la clave del conector de Lovable no autoriza `localhost` y no es editable; el mapa nunca debe quedar en blanco.
- Global market: market_shipments/market_applications accessed only via src/lib/market.functions.ts (RLS no policies); company identified by typed name until login exists. Why: multi-company needs auth later; keep table closed meanwhile.
