"use client";

import { CheckCircle2, MapPin, MapPinOff } from "lucide-react";
import { useEffect, useState } from "react";

type State = "checking" | "granted" | "prompt" | "denied" | "unsupported";

/**
 * Porta de entrada da localização: mostra o botão "Permitir localização" (o celular abre o pedido na hora) e,
 * se estiver bloqueada, explica o caminho para liberar nas configurações do navegador. Um site não consegue abrir
 * as configurações do navegador sozinho: por isso os passos aparecem na tela.
 */
export function LocationGate({
  started,
  color,
}: {
  started: boolean;
  color: string;
}) {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let status: PermissionStatus | null = null;

    if (!("geolocation" in navigator)) {
      void Promise.resolve().then(() => !cancelled && setState("unsupported"));
      return;
    }
    const apply = (s: PermissionStatus) =>
      setState(
        s.state === "granted"
          ? "granted"
          : s.state === "denied"
            ? "denied"
            : "prompt",
      );

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" })
        .then((s) => {
          if (cancelled) return;
          status = s;
          apply(s);
          s.onchange = () => apply(s);
        })
        .catch(() => !cancelled && setState("prompt"));
    } else {
      // navegadores sem a consulta de permissão: o botão faz o pedido e a resposta mostra o resultado
      void Promise.resolve().then(() => !cancelled && setState("prompt"));
    }
    return () => {
      cancelled = true;
      if (status) status.onchange = null;
    };
  }, []);

  function allow() {
    setBusy(true);
    setNote(null);
    navigator.geolocation.getCurrentPosition(
      () => {
        setState("granted");
        setBusy(false);
      },
      (error) => {
        setBusy(false);
        if (error.code === error.PERMISSION_DENIED) setState("denied");
        else
          setNote(
            "Não deu para pegar o sinal de GPS agora. Vá para um local aberto e toque de novo.",
          );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  if (state === "checking") return null;

  if (state === "granted") {
    if (started) return null;
    return (
      <p className="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
        <CheckCircle2 className="h-5 w-5 shrink-0" /> Localização liberada
      </p>
    );
  }

  if (state === "unsupported") {
    return (
      <p className="mt-4 flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
        <MapPinOff className="mt-0.5 h-5 w-5 shrink-0" /> Este navegador não
        consegue enviar a localização. Abra o link no Safari (iPhone) ou no
        Chrome (Android).
      </p>
    );
  }

  const denied = state === "denied";
  return (
    <section
      className={`mt-4 rounded-2xl border-2 bg-white p-4 ${denied ? "border-red-300" : "border-neutral-200"}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${denied ? "bg-red-50 text-red-600" : "bg-sky-50 text-sky-700"}`}
        >
          {denied ? (
            <MapPinOff className="h-6 w-6" />
          ) : (
            <MapPin className="h-6 w-6" />
          )}
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-neutral-900">
            {denied ? "Localização bloqueada" : "Permitir localização"}
          </h2>
          <p className="mt-0.5 text-sm text-neutral-500">
            {denied
              ? "O celular está bloqueando a localização deste app. Libere pelos passos abaixo e toque em “Tentar de novo”."
              : "A logística acompanha a sua rota pela localização do celular, só durante a viagem."}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={allow}
        disabled={busy}
        style={{ backgroundColor: color }}
        className="mt-4 h-14 w-full rounded-xl text-base font-bold text-white transition active:scale-[0.99] disabled:opacity-60"
      >
        {busy
          ? "Pedindo permissão…"
          : denied
            ? "Tentar de novo"
            : "Permitir localização"}
      </button>
      {note && (
        <p className="mt-2 text-center text-sm font-medium text-amber-700">
          {note}
        </p>
      )}

      {denied && (
        <details className="group mt-3 rounded-xl bg-neutral-50 text-sm text-neutral-700">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-3 font-bold text-neutral-900 [&::-webkit-details-marker]:hidden">
            Como liberar nas configurações
            <span className="text-neutral-400 transition group-open:rotate-180">
              ⌄
            </span>
          </summary>
          <div className="space-y-3 px-3 pb-3">
            <div>
              <p className="font-bold text-neutral-900">iPhone (Safari)</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                <li>
                  Toque em <b>Aa</b> (ou no ícone ao lado do endereço) e em{" "}
                  <b>Ajustes do Site</b>.
                </li>
                <li>
                  Em <b>Localização</b>, escolha <b>Permitir</b>.
                </li>
                <li>
                  Ou vá em Ajustes do iPhone → Privacidade e Segurança →
                  Serviços de Localização → Safari (sites) →{" "}
                  <b>Ao Usar o App</b>.
                </li>
              </ol>
            </div>
            <div>
              <p className="font-bold text-neutral-900">Android (Chrome)</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                <li>
                  Toque no ícone ao lado do endereço (cadeado) e em{" "}
                  <b>Permissões</b>.
                </li>
                <li>
                  Em <b>Localização</b>, escolha <b>Permitir</b>.
                </li>
              </ol>
            </div>
            <p className="text-neutral-500">
              Abriu o link pelo WhatsApp? Toque em ⋯ e escolha{" "}
              <b>Abrir no Safari</b> (ou no Chrome): o WhatsApp costuma bloquear
              a localização.
            </p>
          </div>
        </details>
      )}
    </section>
  );
}
