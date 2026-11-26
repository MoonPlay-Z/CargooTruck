import { useEffect, useState } from "react";
import { Camera, Check } from "lucide-react";
import { Field, SelectInput, TextInput } from "@/components/app/Field";
import { BODY_TYPES } from "@/lib/mock";
import { cn } from "@/lib/utils";

export function PhotoInput({
  label,
  name,
  required,
  round,
  className,
}: {
  label: string;
  name: string;
  required?: boolean;
  round?: boolean;
  className?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return (
    <label
      className={cn(
        "relative flex cursor-pointer flex-col items-center gap-2 text-center",
        className,
      )}
    >
      <span
        className={cn(
          "grid place-items-center overflow-hidden border-2 border-dashed bg-muted/50 transition hover:border-primary",
          round ? "size-24 rounded-full" : "aspect-[4/3] w-full rounded-xl",
          url && "border-solid border-primary",
        )}
      >
        {url ? (
          <img src={url} alt={label} className="size-full object-cover" />
        ) : (
          <Camera className="size-6 text-muted-foreground" />
        )}
      </span>
      <span className="flex items-center gap-1 text-xs font-medium">
        {url && <Check className="size-3 text-primary" />}
        {label}
        {required && <span className="text-destructive">*</span>}
      </span>
      <input
        type="file"
        name={name}
        accept="image/*"
        capture="environment"
        required={required}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          setUrl(f ? URL.createObjectURL(f) : null);
        }}
      />
    </label>
  );
}

export function IdentityPhotos() {
  return (
    <div className="grid grid-cols-[auto_1fr] items-end gap-4 rounded-xl border p-4">
      <PhotoInput label="Foto de perfil" name="profilePhoto" required round />
      <PhotoInput label="Foto de la cédula" name="idPhoto" required />
      <p className="col-span-2 text-xs text-muted-foreground">
        Ambas fotos son obligatorias. La cara debe verse clara y la cédula completa y legible.
      </p>
    </div>
  );
}

const SIDES = [
  "Frente",
  "Trasera",
  "Lateral izquierdo",
  "Lateral derecho",
  "Cabina",
  "Área de carga",
];

export function VehicleFields({ required = true }: { required?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Marca">
        <TextInput name="make" required={required} placeholder="Mack, Iveco, Chevrolet…" />
      </Field>
      <Field label="Modelo">
        <TextInput name="model" required={required} placeholder="Granite, NPR…" />
      </Field>
      <Field label="Placa">
        <TextInput name="plate" required={required} className="uppercase" maxLength={12} />
      </Field>
      <Field label="Carrocería">
        <SelectInput name="body" options={BODY_TYPES} />
      </Field>
      <Field label="Peso de carga (kg)">
        <TextInput name="weight" type="number" min={1} step="0.01" required={required} />
      </Field>
      <Field label="Volumen de carga (m³)">
        <TextInput name="volume" type="number" min={0.1} step="0.01" required={required} />
      </Field>
      <div className="sm:col-span-2">
        <p className="mb-2 text-sm font-medium">
          Fotos del vehículo (6) <span className="text-destructive">*</span>
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SIDES.map((s, i) => (
            <PhotoInput key={s} label={s} name={`vehiclePhoto${i + 1}`} required={required} />
          ))}
        </div>
      </div>
    </div>
  );
}
