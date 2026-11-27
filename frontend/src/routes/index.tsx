import { createFileRoute, Link } from "@tanstack/react-router";
import {
  MessageCircle,
  Phone,
  ArrowRight,
  Route as RouteIcon,
  ShieldCheck,
  Wallet,
  Truck,
  Package,
  Building2,
  User,
  Check,
  ChevronDown,
} from "lucide-react";
import { DriverQrCard } from "@/components/app/DriverQrCard";
import heroPoster from "@/assets/landing/truck_highway_poster.jpg";
import heroBg from "@/assets/landing/hero_road_wide.jpg";
import dockImg from "@/assets/landing/loading_dock.jpg";
import fleetImg from "@/assets/landing/truck_fleet.jpg";
import driverImg from "@/assets/landing/driver_phone.jpg";

const AUDIENCE_IMGS = [
  { src: dockImg, alt: "Mercancía en paletas cargándose en un camión" },
  { src: fleetImg, alt: "Flota de camiones de una empresa transportista" },
  { src: driverImg, alt: "Chofer con su camión propio usando el teléfono" },
];

const TITLE = "CargooTruck — Fletes y carga de retorno en Venezuela";
const DESC =
  "Envía tu carga con transportistas verificados o llena el viaje de vuelta de tu camión. Para empresas que envían, empresas transportistas y choferes freelancer en Venezuela.";

const faqs = [
  {
    q: "¿Qué es CargooTruck?",
    a: "Es una plataforma venezolana que conecta a empresas que necesitan enviar carga con empresas transportistas y choferes freelancer con camión propio, aprovechando los viajes de retorno (backhaul) para que ningún camión vuelva vacío.",
  },
  {
    q: "¿Cómo se garantiza el pago?",
    a: "El cliente paga al reservar y el dinero queda retenido en escrow. Al iniciar el viaje se libera un anticipo del 35% del neto al transportista y el resto al confirmar la entrega.",
  },
  {
    q: "¿Puedo trabajar como chofer freelancer con mi propio camión?",
    a: "Sí. Te registras como freelancer, verificas tu cédula, licencia, certificado médico y los documentos de tu vehículo, y luego puedes tomar cargas directamente o trabajar con empresas transportistas.",
  },
  {
    q: "¿Qué tipos de camión aceptan?",
    a: "Cava, plataforma, granelero, chuto, 350, NPR y gandola, con remolques incluidos.",
  },
  {
    q: "¿En qué zonas funciona?",
    a: "En las rutas de carga de Venezuela, como Caracas, Valencia, Maracay, Barquisimeto, Maracaibo, Puerto Cabello, Puerto La Cruz y Mérida.",
  },
  {
    q: "¿Cómo se protege la carga durante el viaje?",
    a: "Cada viaje se sigue en tiempo real; las paradas deben justificarse, hay alertas por desvíos o pérdida de señal y el chofer puede reportar una amenaza de forma silenciosa.",
  },
];

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "/" },
      { property: "og:locale", content: "es_VE" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESC },
    ],
    links: [{ rel: "canonical", href: "/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              name: "CargooTruck",
              description: DESC,
              telephone: "+58-412-772-3148",
              areaServed: { "@type": "Country", name: "Venezuela" },
            },
            {
              "@type": "Service",
              serviceType: "Transporte de carga por carretera y backhaul",
              provider: { "@type": "Organization", name: "CargooTruck" },
              areaServed: { "@type": "Country", name: "Venezuela" },
              audience: [
                { "@type": "BusinessAudience", name: "Empresas que envían carga" },
                { "@type": "BusinessAudience", name: "Empresas transportistas" },
                { "@type": "Audience", name: "Choferes freelancer con camión propio" },
              ],
            },
          ],
        }),
      },
    ],
  }),
  component: Index,
});

const audiences = [
  {
    icon: Package,
    who: "Empresas que envían",
    t: "Envía tu carga sin buscar camión",
    points: [
      "Publica origen, destino, peso y tipo de camión",
      "Recibe transportistas verificados",
      "Paga seguro: el dinero queda retenido hasta la entrega",
      "Sigue tu carga en el mapa en vivo",
    ],
    cta: "Publicar mi primera carga",
    to: "/registro/empresa" as const,
    search: { tipo: "emisora" as const },
  },
  {
    icon: Building2,
    who: "Empresas transportistas",
    t: "Llena el viaje de vuelta de tu flota",
    points: [
      "Encuentra cargas de retorno en tu misma ruta",
      "Asigna choferes, vehículos y remolques",
      "Cobra un 35% de anticipo al salir",
      "Suma choferes freelancer cuando te falte unidad",
    ],
    cta: "Registrar mi empresa",
    to: "/registro/empresa" as const,
    search: { tipo: "transportista" as const },
  },
  {
    icon: User,
    who: "Choferes freelancer",
    t: "Tu camión, tus viajes, tu dinero",
    points: [
      "Toma cargas directamente o con empresas",
      "Sin kilómetros vacíos al volver",
      "Anticipo al iniciar y pago garantizado",
      "Botón de amenaza silencioso en ruta",
    ],
    cta: "Registrarme como chofer",
    to: "/registro/freelancer" as const,
  },
];

const steps = [
  { n: "1", t: "Crea tu cuenta", d: "Registro en minutos y verificación de documentos." },
  {
    n: "2",
    t: "Publica o encuentra",
    d: "Publica una carga o toma una que va por tu ruta, ida o retorno.",
  },
  { n: "3", t: "Viaja seguro", d: "Seguimiento en vivo, paradas justificadas y alertas." },
  { n: "4", t: "Cobra garantizado", d: "Anticipo al salir y el resto al entregar." },
];

const features = [
  {
    icon: RouteIcon,
    t: "Backhaul automático",
    d: "Emparejamos cargas con camiones que ya van en esa ruta.",
  },
  {
    icon: Wallet,
    t: "Pago en garantía",
    d: "El dinero queda retenido y se libera por etapas del viaje.",
  },
  {
    icon: ShieldCheck,
    t: "Seguridad en ruta",
    d: "Ubicación en vivo, alertas y reporte de amenazas.",
  },
  { icon: Truck, t: "Todo verificado", d: "Empresas, choferes, vehículos y remolques revisados." },
];

const WA =
  "https://wa.me/584127723148?text=" +
  encodeURIComponent("Hola, quiero información sobre CargooTruck");
const TEL = "tel:+584127723148";

const cities = [
  "Caracas",
  "Valencia",
  "Maracay",
  "Barquisimeto",
  "Maracaibo",
  "Puerto Cabello",
  "Puerto La Cruz",
  "Mérida",
];

function Index() {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary font-display text-sm font-bold text-accent">
              CT
            </span>
            <span className="truncate font-display font-semibold">CargooTruck</span>
          </Link>
          <nav className="flex shrink-0 items-center gap-1 text-sm">
            <a href="#para-quien" className="hidden rounded-xl px-3 py-2 hover:bg-muted md:block">
              Para quién
            </a>
            <a
              href="#como-funciona"
              className="hidden rounded-xl px-3 py-2 hover:bg-muted md:block"
            >
              Cómo funciona
            </a>
            <a href="#preguntas" className="hidden rounded-xl px-3 py-2 hover:bg-muted md:block">
              Preguntas
            </a>
            <Link to="/login" className="rounded-xl px-3 py-2 hover:bg-muted">
              Entrar
            </Link>
            <Link
              to="/registro/freelancer"
              className="rounded-xl bg-primary px-3 py-2 font-medium text-primary-foreground"
            >
              Empezar
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative isolate overflow-hidden">
          <img
            src={heroBg}
            alt="Camión de carga avanzando por una carretera de montaña en Venezuela"
            width={1920}
            height={768}
            className="absolute inset-0 -z-10 size-full object-cover"
          />
          <div className="absolute inset-0 -z-10 bg-linear-to-r from-background via-background/90 to-background/40" />
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-20 pt-10 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                <span className="size-2 rounded-full bg-accent" /> Fletes y carga en Venezuela
              </p>
              <h1 className="mt-6 font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
                Ningún camión vuelve <span className="rounded-lg bg-accent px-2">vacío</span>.
              </h1>
              <p className="mt-6 max-w-lg text-lg text-muted-foreground">
                Envía tu carga con transportistas verificados o llena el viaje de vuelta de tu
                camión. Pago en garantía y seguimiento en vivo.
              </p>
              <p className="mt-8 text-sm font-medium">¿Qué necesitas hoy?</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <Link
                  to="/registro/empresa"
                  search={{ tipo: "emisora" }}
                  className="group flex items-center justify-between gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-medium text-primary-foreground"
                >
                  Enviar carga{" "}
                  <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
                </Link>
                <Link
                  to="/registro/empresa"
                  search={{ tipo: "transportista" }}
                  className="flex items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3 text-sm font-medium hover:bg-muted"
                >
                  Tengo flota <ArrowRight className="size-4" />
                </Link>
                <Link
                  to="/registro/freelancer"
                  className="flex items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3 text-sm font-medium hover:bg-muted"
                >
                  Soy chofer <ArrowRight className="size-4" />
                </Link>
              </div>
              <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                {["Registro gratis", "Documentos verificados", "Anticipo del 35%"].map((x) => (
                  <li key={x} className="flex items-center gap-1.5">
                    <Check className="size-4 text-success" />
                    {x}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative">
              <div className="relative aspect-[5/4] overflow-hidden rounded-3xl border shadow-2xl">
                <img
                  src={heroPoster}
                  alt="Camión de carga en carretera venezolana"
                  className="size-full object-cover"
                />
                <span className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-background/85 px-3 py-1 text-xs font-medium backdrop-blur">
                  <span className="size-2 animate-pulse rounded-full bg-success" />
                  En ruta ahora
                </span>
              </div>
              <div className="absolute -bottom-6 left-4 right-4 rounded-2xl border bg-card p-4 shadow-xl sm:left-auto sm:w-72">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Retorno emparejado</span>
                  <span className="font-mono">ETA 14:45</span>
                </div>
                <p className="mt-2 font-display text-lg font-semibold">Valencia → Barquisimeto</p>
                <div className="mt-3 h-1.5 rounded-full bg-muted">
                  <div className="h-full w-[64%] rounded-full bg-accent" />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="para-quien" className="scroll-mt-20 border-t bg-card">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
              Para quién es
            </p>
            <h2 className="mt-2 max-w-2xl font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              Una sola plataforma para quien envía y para quien transporta
            </h2>
            <div className="mt-10 grid gap-4 lg:grid-cols-3">
              {audiences.map((a, i) => (
                <article
                  key={a.who}
                  className="flex flex-col overflow-hidden rounded-2xl border bg-background"
                >
                  <img
                    src={AUDIENCE_IMGS[i]?.src}
                    alt={AUDIENCE_IMGS[i]?.alt ?? ""}
                    loading="lazy"
                    width={1536}
                    height={1024}
                    className="aspect-[3/2] w-full object-cover"
                  />
                  <div className="flex flex-1 flex-col p-6">
                    <div className="flex items-center gap-3">
                      <span className="grid size-10 place-items-center rounded-xl bg-accent">
                        <a.icon className="size-5 text-accent-foreground" />
                      </span>
                      <span className="text-sm font-medium text-muted-foreground">{a.who}</span>
                    </div>
                    <h3 className="mt-5 font-display text-xl font-semibold">{a.t}</h3>
                    <ul className="mt-4 flex-1 space-y-2 text-sm">
                      {a.points.map((p) => (
                        <li key={p} className="flex gap-2">
                          <Check className="mt-0.5 size-4 shrink-0 text-success" />
                          {p}
                        </li>
                      ))}
                    </ul>
                    <Link
                      to={a.to}
                      search={("search" in a ? a.search : {}) as never}
                      className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
                    >
                      {a.cta}
                      <ArrowRight className="size-4" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="relative isolate overflow-hidden">
          <img
            src={fleetImg}
            alt=""
            loading="lazy"
            width={1536}
            height={1024}
            className="absolute inset-0 -z-10 size-full object-cover"
          />
          <div className="absolute inset-0 -z-10 bg-primary/80" />
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-20 text-primary-foreground sm:px-6">
            <p className="font-mono text-xs uppercase tracking-widest opacity-80">
              Carga de retorno
            </p>
            <h2 className="max-w-2xl font-display text-3xl font-semibold tracking-tight sm:text-5xl">
              Cada kilómetro de vuelta,{" "}
              <span className="rounded-lg bg-accent px-2 text-accent-foreground">pagado</span>.
            </h2>
            <p className="max-w-xl opacity-90">
              Publica tu ruta de regreso y te mostramos las cargas que van en tu mismo camino y
              caben en tu camión.
            </p>
            <Link
              to="/registro/empresa"
              search={{ tipo: "transportista" }}
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 font-semibold text-accent-foreground"
            >
              Llenar mi viaje de vuelta <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>

        <section id="como-funciona" className="scroll-mt-20 mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Cómo funciona
          </p>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            De la carga al cobro en 4 pasos
          </h2>
          <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s) => (
              <li key={s.n} className="rounded-2xl border bg-card p-5">
                <span className="font-mono text-sm text-muted-foreground">0{s.n}</span>
                <h3 className="mt-3 font-display text-lg font-semibold">{s.t}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{s.d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <div key={f.t}>
                <f.icon className="size-6" />
                <h3 className="mt-3 font-semibold">{f.t}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{f.d}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-y bg-card">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <h2 className="font-display text-2xl font-semibold tracking-tight">
              Rutas de carga en toda Venezuela
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Cargas de ida y de retorno entre las principales ciudades y puertos del país.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2">
              {cities.map((c) => (
                <li key={c} className="rounded-full border bg-background px-3 py-1.5 text-sm">
                  {c}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="acceso-chofer" className="border-b bg-muted/30">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.1fr]">
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Acceso móvil
              </p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight sm:text-3xl">
                Abre el login de chofer directo en tu teléfono
              </h2>
              <p className="mt-3 text-sm text-muted-foreground">
                Si estás viendo CargooTruck en una computadora de despacho o en la oficina, escanea
                este código QR con la cámara de tu teléfono para abrir el inicio de sesión de
                chofer y comenzar tu ruta GPS sin escribir la dirección.
              </p>
              <div className="mt-5">
                <Link
                  to="/login"
                  search={{ next: "/app/gps" }}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
                >
                  Ir al login de chofer
                  <ArrowRight className="size-4" />
                </Link>
              </div>
            </div>
            <DriverQrCard mode="login" />
          </div>
        </section>

        <section id="preguntas" className="scroll-mt-20 mx-auto max-w-3xl px-4 py-20 sm:px-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight">
            Preguntas frecuentes
          </h2>
          <div className="mt-8 divide-y rounded-2xl border bg-card">
            {faqs.map((f) => (
              <details key={f.q} className="group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <ChevronDown className="size-4 shrink-0 transition group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="px-4 pb-20 sm:px-6">
          <div className="mx-auto max-w-6xl rounded-3xl bg-primary px-6 py-14 text-center text-primary-foreground sm:px-12">
            <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              Tu próximo viaje ya tiene carga de vuelta
            </h2>
            <p className="mx-auto mt-3 max-w-xl opacity-80">Crea tu cuenta gratis y empieza hoy.</p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                to="/registro/empresa"
                className="rounded-xl bg-accent px-5 py-3 font-semibold text-accent-foreground"
              >
                Soy empresa
              </Link>
              <Link
                to="/registro/freelancer"
                className="rounded-xl border border-primary-foreground/30 px-5 py-3 font-medium"
              >
                Soy chofer freelancer
              </Link>
            </div>
            <p className="mt-8 text-sm opacity-80">¿Prefieres hablar con alguien?</p>
            <div className="mt-3 flex flex-col justify-center gap-3 sm:flex-row">
              <a
                href={WA}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-success px-5 py-3 font-medium text-primary-foreground"
              >
                <MessageCircle className="size-4" />
                Escríbenos por WhatsApp
              </a>
              <a
                href={TEL}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-primary-foreground/30 px-5 py-3 font-medium"
              >
                <Phone className="size-4" />
                Llamar 0412-772-3148
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:justify-between sm:px-6">
          <p>
            © CargooTruck · Venezuela ·{" "}
            <a href={TEL} className="hover:text-foreground">
              0412-772-3148
            </a>
          </p>
          <nav className="flex gap-4">
            <Link to="/login">Entrar</Link>
            <Link to="/sistema">Sistema</Link>
            <Link to="/salud">Estado</Link>
          </nav>
        </div>
      </footer>

      <a
        href={WA}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Escríbenos por WhatsApp"
        className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-full bg-success px-4 py-3 text-sm font-semibold text-primary-foreground shadow-xl transition hover:brightness-110"
      >
        <MessageCircle className="size-5" />
        <span className="hidden sm:inline">WhatsApp</span>
      </a>
    </div>
  );
}
