import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ImagePlus, Info, LayoutDashboard, RotateCcw, Trash2, Upload, Users, Wallet } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { BrandLogo, useBranding } from "@/core/branding";
import { useAsync } from "@/core/hooks";
import { Badge, Button, Card, ErrorBox, Field, Input, PageHeader, Select, Spinner, cx, useFeedback } from "@/core/ui";
import {
  BRANDING_DEFAULTS, CURATED_COLORS, LOGO_MAX_BYTES, NAME_MAX, SIDEBAR_STYLES, SUBTITLE_MAX,
  ensureContrast, isHexColor, themeVariables,
  type Branding, type BrandingSettings, type SidebarStyle,
} from "@shared/branding";

interface ScopeSettings extends BrandingSettings { updated_at?: string }
interface SettingsResponse {
  canEditGlobal: boolean;
  global: ScopeSettings | null;
  campuses: { id: number; name: string; settings: ScopeSettings | null }[];
}
interface Form { display_name: string; subtitle: string; primary_color: string | null; sidebar_style: SidebarStyle | null }

const toForm = (s: ScopeSettings | null): Form => ({
  display_name: s?.display_name ?? "",
  subtitle: s?.subtitle ?? "",
  primary_color: s?.primary_color ?? null,
  sidebar_style: s?.sidebar_style ?? null,
});

/** Reduz o logo para no máximo 512 px e o converte em PNG (ou WebP, se ficar grande). */
async function prepareLogo(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif|bmp|svg\+xml)$/.test(file.type)) throw new Error("Escolha uma imagem (PNG, JPG ou WebP).");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("Não foi possível ler a imagem.")); img.src = url; });
    const k = Math.min(1, 512 / Math.max(img.naturalWidth || 512, img.naturalHeight || 512));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((img.naturalWidth || 512) * k));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || 512) * k));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    let data = canvas.toDataURL("image/png");
    if (data.length * 0.75 > LOGO_MAX_BYTES) data = canvas.toDataURL("image/webp", 0.9);
    if (data.length * 0.75 > LOGO_MAX_BYTES) data = canvas.toDataURL("image/jpeg", 0.85);
    if (data.length * 0.75 > LOGO_MAX_BYTES) throw new Error("A imagem continua grande demais. Use um arquivo mais simples.");
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Miniatura do sistema com a aparência escolhida (usa as mesmas classes do sistema). */
function Preview({ b }: { b: Branding }) {
  const vars = themeVariables(b) as React.CSSProperties;
  const nav = [
    { icon: LayoutDashboard, label: "Painel", active: true },
    { icon: Users, label: "Registrar culto" },
    { icon: Wallet, label: "Lançar ofertas" },
  ];
  return (
    <div style={vars} className="overflow-hidden rounded-xl bg-slate-50 shadow-sm ring-1 ring-slate-200" aria-label="Pré-visualização">
      <div className="flex h-[300px]">
        <div className="flex w-44 shrink-0 flex-col border-r border-sidebar-border bg-sidebar">
          <div className="flex items-center gap-2 px-3 py-3">
            <BrandLogo branding={b} className={cx("size-7 shrink-0 rounded-md", b.logo_url ? "bg-white p-0.5" : "ring-1 ring-white/20")} />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[11px] font-semibold text-sidebar-fg">{b.display_name}</p>
              <p className="truncate text-[9px] text-sidebar-muted">{b.subtitle}</p>
            </div>
          </div>
          <p className="px-3 pb-1 pt-2 text-[8px] font-semibold uppercase tracking-wider text-sidebar-muted">Público dos cultos</p>
          <div className="space-y-0.5 px-2">
            {nav.map((n) => (
              <div key={n.label} className={cx("flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] font-medium", n.active ? "bg-sidebar-active text-sidebar-fg" : "text-sidebar-text")}>
                <n.icon className="size-3.5" /> {n.label}
              </div>
            ))}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="h-9 border-b border-slate-200 bg-white" />
          <div className="space-y-3 p-4">
            <p className="text-sm font-semibold text-slate-900">Painel</p>
            <div className="rounded-lg bg-gradient-to-br from-brand-900 to-brand-700 p-3 text-white">
              <p className="text-[10px] text-white/70">Público total</p>
              <p className="text-lg font-semibold">1.668</p>
            </div>
            <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
              <p className="text-[11px] text-slate-600">Último culto: <span className="font-medium text-brand-700">ver detalhes</span></p>
              <div className="mt-2 flex items-center gap-2">
                <span className="rounded-md bg-brand-600 px-2.5 py-1 text-[11px] font-medium text-white">Salvar</span>
                <span className="rounded-md bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-700">Destaque</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppearancePage() {
  const { campus, access } = useAuth();
  const { reload: reloadBranding } = useBranding();
  const { toast, confirm } = useFeedback();
  const data = useAsync(() => api.get<SettingsResponse>("/branding/settings"), []);
  const [scope, setScope] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(toForm(null));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // escopo inicial: a sede selecionada (se puder), senão o padrão geral
  useEffect(() => {
    if (!data.data || scope) return;
    const d = data.data;
    const here = d.campuses.find((c) => c.id === campus?.id);
    setScope(here ? String(here.id) : d.canEditGlobal ? "global" : String(d.campuses[0]?.id ?? ""));
  }, [data.data, scope, campus]);

  const d = data.data;
  const current = useMemo(() => {
    if (!d || !scope) return null;
    if (scope === "global") return { name: "Padrão de todas as sedes", settings: d.global };
    const c = d.campuses.find((x) => String(x.id) === scope);
    return c ? { name: c.name, settings: c.settings } : null;
  }, [d, scope]);

  useEffect(() => { if (current) setForm(toForm(current.settings)); }, [current]);

  if (data.loading && !d) return <Spinner />;
  if (data.error) return <ErrorBox message={data.error} onRetry={data.reload} />;
  if (!d || !current || !scope) return <Spinner />;

  const isGlobal = scope === "global";
  // o que é herdado quando um campo fica em branco
  const inherited = {
    display_name: (!isGlobal && d.global?.display_name) || BRANDING_DEFAULTS.display_name,
    subtitle: (!isGlobal && d.global?.subtitle) || BRANDING_DEFAULTS.subtitle,
    primary_color: (!isGlobal && d.global?.primary_color) || null,
    sidebar_style: (!isGlobal && d.global?.sidebar_style) || BRANDING_DEFAULTS.sidebar_style,
  };
  const logoVersion = current.settings?.logo_version ?? null;
  const inheritedLogo = !isGlobal && d.global?.logo_version ? `/api/branding/logo/0?v=${d.global.logo_version}` : null;
  const preview: Branding = {
    display_name: form.display_name.trim() || inherited.display_name,
    subtitle: form.subtitle.trim() || inherited.subtitle,
    primary_color: form.primary_color ?? inherited.primary_color,
    sidebar_style: form.sidebar_style ?? inherited.sidebar_style,
    logo_url: logoVersion ? `/api/branding/logo/${isGlobal ? 0 : scope}?v=${logoVersion}` : inheritedLogo,
  };
  const effectiveColor = preview.primary_color ?? BRANDING_DEFAULTS.primary_color;
  const contrast = ensureContrast(effectiveColor);
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(current.settings));
  const scopePath = isGlobal ? "global" : scope;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api.put(`/branding/settings/${scopePath}`, {
        display_name: form.display_name.trim() || null,
        subtitle: form.subtitle.trim() || null,
        primary_color: form.primary_color,
        sidebar_style: form.sidebar_style,
      });
      toast("Aparência salva.");
      await data.reload();
      await reloadBranding();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const dataUrl = await prepareLogo(file);
      await api.put(`/branding/settings/${scopePath}/logo`, { data: dataUrl });
      toast("Logo atualizado.");
      await data.reload();
      await reloadBranding();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao enviar o logo.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removeLogo() {
    if (!(await confirm({ title: "Remover o logo?", message: isGlobal ? "O sistema volta a usar o ícone padrão." : "A sede passa a usar o logo do padrão geral (ou o ícone do sistema).", confirmLabel: "Remover", danger: true }))) return;
    await api.del(`/branding/settings/${scopePath}/logo`);
    toast("Logo removido.");
    await data.reload();
    await reloadBranding();
  }

  async function reset() {
    if (!(await confirm({ title: "Restaurar o padrão?", message: isGlobal ? "Nome, logo, cores e menu voltam ao padrão do sistema para todas as sedes que não têm aparência própria." : `${current!.name} volta a usar a aparência do padrão geral (nome, logo, cores e menu).`, confirmLabel: "Restaurar", danger: true }))) return;
    await api.del(`/branding/settings/${scopePath}`);
    toast("Aparência restaurada.");
    await data.reload();
    await reloadBranding();
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Aparência" description="Nome, logo e cores do sistema. Cada sede pode ter a sua; o que ficar em branco segue o padrão geral." />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Configurar" className="sm:w-80">
          <Select value={scope} onChange={(e) => setScope(e.target.value)}>
            {d.canEditGlobal && <option value="global">Padrão de todas as sedes</option>}
            {d.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}{c.settings ? " (personalizada)" : ""}</option>)}
          </Select>
        </Field>
        <p className="flex items-start gap-1.5 pb-2 text-xs text-slate-500">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          {isGlobal ? "Vale para a tela de login e para todas as sedes sem aparência própria." : "Vale para quem estiver com esta sede selecionada."}
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="space-y-5">
          {error && <ErrorBox message={error} />}

          <Card title="Identidade">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome exibido" hint={`Aparece no menu, na aba do navegador e nos PDFs. Em branco: “${inherited.display_name}”.`}>
                <Input value={form.display_name} maxLength={NAME_MAX} placeholder={inherited.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
              </Field>
              <Field label="Subtítulo" hint={`Em branco: “${inherited.subtitle}”.`}>
                <Input value={form.subtitle} maxLength={SUBTITLE_MAX} placeholder={inherited.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} />
              </Field>
            </div>
          </Card>

          <Card title="Logo da igreja">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex size-24 shrink-0 items-center justify-center rounded-xl bg-slate-100 ring-1 ring-slate-200">
                {preview.logo_url ? <img src={preview.logo_url} alt="Logo" className="max-h-20 max-w-20 object-contain" /> : <ImagePlus className="size-8 text-slate-300" />}
              </div>
              <div className="space-y-2 text-sm">
                <p className="text-slate-600">
                  {logoVersion ? "Logo próprio desta configuração." : inheritedLogo ? "Usando o logo do padrão geral." : "Sem logo: o sistema usa o ícone padrão."}
                </p>
                <p className="text-xs text-slate-500">PNG, JPG ou WebP. Prefira fundo transparente e formato quadrado. A imagem é reduzida automaticamente.</p>
                <div className="flex flex-wrap gap-2">
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                  <Button variant="secondary" icon={<Upload className="size-4" />} loading={uploading} onClick={() => fileRef.current?.click()}>{logoVersion ? "Trocar logo" : "Enviar logo"}</Button>
                  {logoVersion && <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={removeLogo}>Remover</Button>}
                </div>
              </div>
            </div>
          </Card>

          <Card title="Cor principal">
            <p className="mb-3 text-sm text-slate-600">Usada no menu, nos botões, links e destaques. Os demais tons são calculados a partir dela.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setForm({ ...form, primary_color: null })}
                className={cx("flex h-10 items-center gap-2 rounded-lg px-3 text-sm ring-1", form.primary_color === null ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50")}>
                <span className="size-4 rounded-full ring-1 ring-black/10" style={{ background: inherited.primary_color ?? BRANDING_DEFAULTS.primary_color }} />
                {isGlobal ? "Original do sistema" : "Igual ao padrão"}
              </button>
              {CURATED_COLORS.map((c) => {
                const on = form.primary_color?.toLowerCase() === c.hex;
                return (
                  <button key={c.hex} type="button" title={c.name} aria-label={c.name} aria-pressed={on} onClick={() => setForm({ ...form, primary_color: c.hex })}
                    className={cx("flex size-10 items-center justify-center rounded-lg ring-offset-2 transition", on ? "ring-2 ring-slate-900" : "hover:scale-105")} style={{ background: c.hex }}>
                    {on && <Check className="size-5 text-white" />}
                  </button>
                );
              })}
              <label className={cx("flex h-10 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm ring-1", form.primary_color && !CURATED_COLORS.some((c) => c.hex === form.primary_color) ? "ring-2 ring-slate-900" : "ring-slate-300 hover:bg-slate-50")}>
                <input type="color" className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0" value={effectiveColor}
                  onChange={(e) => isHexColor(e.target.value) && setForm({ ...form, primary_color: e.target.value.toLowerCase() })} aria-label="Cor personalizada" />
                Personalizada
              </label>
            </div>
            {contrast.adjusted && (
              <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
                <Info className="mt-0.5 size-3.5 shrink-0" />
                Essa cor é clara demais para texto branco; o sistema usa um tom um pouco mais escuro (<span className="font-mono">{contrast.hex}</span>) para manter botões e menus legíveis.
              </p>
            )}
          </Card>

          <Card title="Menu lateral">
            <div className="grid gap-2 sm:grid-cols-3">
              {SIDEBAR_STYLES.map((s) => {
                const on = (form.sidebar_style ?? null) === s.value;
                const vars = themeVariables({ primary_color: preview.primary_color, sidebar_style: s.value }) as React.CSSProperties;
                return (
                  <button key={s.value} type="button" onClick={() => setForm({ ...form, sidebar_style: s.value })} aria-pressed={on}
                    className={cx("overflow-hidden rounded-lg text-left ring-1 transition", on ? "ring-2 ring-brand-600" : "ring-slate-200 hover:ring-slate-300")}>
                    <div style={vars} className="flex h-16 bg-slate-50">
                      <div className="w-14 space-y-1 border-r border-sidebar-border bg-sidebar p-2">
                        <div className="h-1.5 w-8 rounded bg-sidebar-fg/70" />
                        <div className="h-2.5 rounded bg-sidebar-active" />
                        <div className="h-1.5 w-7 rounded bg-sidebar-muted/60" />
                        <div className="h-1.5 w-6 rounded bg-sidebar-muted/60" />
                      </div>
                      <div className="flex-1 p-2"><div className="h-3 w-10 rounded bg-brand-600" /></div>
                    </div>
                    <div className="px-3 py-2">
                      <p className="flex items-center gap-1 text-sm font-medium text-slate-900">{s.label}{on && <Check className="size-3.5 text-brand-600" />}</p>
                      <p className="text-xs text-slate-500">{s.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setForm({ ...form, sidebar_style: null })} className={cx("mt-2 text-xs font-medium", form.sidebar_style === null ? "text-slate-400" : "text-brand-700 hover:underline")} disabled={form.sidebar_style === null}>
              {form.sidebar_style === null ? `Seguindo o padrão (${SIDEBAR_STYLES.find((s) => s.value === inherited.sidebar_style)?.label.toLowerCase()})` : "Voltar a seguir o padrão"}
            </button>
          </Card>

          <div className="flex flex-wrap items-center gap-2">
            <Button loading={saving} onClick={save} disabled={!dirty}>Salvar aparência</Button>
            {dirty && <Badge tone="amber">Alterações não salvas</Badge>}
            {current.settings && <Button variant="ghost" icon={<RotateCcw className="size-4" />} onClick={reset} className="ml-auto">Restaurar padrão</Button>}
          </div>
        </div>

        <div className="space-y-2 lg:sticky lg:top-4">
          <p className="text-sm font-medium text-slate-700">Pré-visualização</p>
          <Preview b={preview} />
          <p className="text-xs text-slate-500">Os textos, a disposição e os ícones do sistema não mudam: a aparência só ajusta identidade e cores.</p>
          {!access.can("branding.manage") && null}
        </div>
      </div>
    </div>
  );
}
