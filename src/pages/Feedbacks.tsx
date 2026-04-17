import { useMemo, useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { FileText, Loader2, MessageSquare, PencilLine, Plus, Search, Send, Trash2, X } from "lucide-react";
import { useFeedbacks } from "@/hooks/useFeedbacks";
import { useFuncionarios } from "@/hooks/useFuncionarios";
import {
  EVALUATION_PERIOD_OPTIONS,
  type PerformanceActionPlanInput,
  type PerformanceFeedback,
  type PerformanceFeedbackInput,
} from "@/types/rh";

const EMPTY_ACAO: PerformanceActionPlanInput = {
  action: "",
  due_date: "",
  responsible_id: null,
};

const EMPTY_FORM: PerformanceFeedbackInput = {
  collaborator_id: 0,
  evaluator_id: 0,
  evaluation_period: "",
  strengths: "",
  improvements: "",
  action_plans: [],
};

function dt(v?: string | null) {
  if (!v) return "-";
  return new Date(`${v}T00:00:00`).toLocaleDateString("pt-BR");
}

function dtHora(v?: string | null) {
  if (!v) return "-";
  return new Date(v).toLocaleString("pt-BR");
}

function truncar(texto: string | null | undefined, n = 120) {
  if (!texto) return "-";
  return texto.length > n ? `${texto.slice(0, n)}…` : texto;
}

export default function FeedbacksPage() {
  const {
    feedbacks,
    loading,
    criarFeedback,
    atualizarRascunho,
    submeterFeedback,
    atualizarAcao,
  } = useFeedbacks();
  const { funcionarios } = useFuncionarios();

  const [search, setSearch] = useState("");
  const [periodoFilter, setPeriodoFilter] = useState<string>("all");
  const [avaliadorFilter, setAvaliadorFilter] = useState<string>("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PerformanceFeedback | null>(null);
  const [form, setForm] = useState<PerformanceFeedbackInput>(EMPTY_FORM);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmSubmitId, setConfirmSubmitId] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    return feedbacks.filter((f) => {
      const byName = (f.collaborator_nome ?? "").toLowerCase().includes(search.toLowerCase());
      const byPeriodo = periodoFilter === "all" || f.evaluation_period === periodoFilter;
      const byAvaliador = avaliadorFilter === "all" || String(f.evaluator_id) === avaliadorFilter;
      return byName && byPeriodo && byAvaliador;
    });
  }, [feedbacks, search, periodoFilter, avaliadorFilter]);

  const agrupado = useMemo(() => {
    const map = new Map<string, PerformanceFeedback[]>();
    for (const f of filtered) {
      const key = f.evaluation_period || "Sem período";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(f);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const detail = detailId ? feedbacks.find((f) => f.id === detailId) ?? null : null;

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setErrorMsg(null);
    setFormOpen(true);
  };

  const openEdit = (f: PerformanceFeedback) => {
    if (f.status === "submitted") {
      setErrorMsg("Feedbacks enviados não podem ser editados.");
      return;
    }
    setEditing(f);
    setForm({
      collaborator_id: f.collaborator_id,
      evaluator_id: f.evaluator_id,
      evaluation_period: f.evaluation_period,
      strengths: f.strengths ?? "",
      improvements: f.improvements ?? "",
      action_plans: f.action_plans.map((p) => ({
        action: p.action,
        due_date: p.due_date,
        responsible_id: p.responsible_id,
      })),
    });
    setErrorMsg(null);
    setFormOpen(true);
  };

  const fechar = () => {
    setFormOpen(false);
    setEditing(null);
    setForm(EMPTY_FORM);
    setErrorMsg(null);
  };

  const addAcao = () => {
    setForm((prev) => ({ ...prev, action_plans: [...prev.action_plans, { ...EMPTY_ACAO }] }));
  };

  const updateAcao = (idx: number, patch: Partial<PerformanceActionPlanInput>) => {
    setForm((prev) => ({
      ...prev,
      action_plans: prev.action_plans.map((a, i) => (i === idx ? { ...a, ...patch } : a)),
    }));
  };

  const removeAcao = (idx: number) => {
    setForm((prev) => ({ ...prev, action_plans: prev.action_plans.filter((_, i) => i !== idx) }));
  };

  const salvarRascunho = async () => {
    setSaving(true);
    setErrorMsg(null);
    const result = editing
      ? await atualizarRascunho(editing.id, form)
      : await criarFeedback(form);
    setSaving(false);

    if (!result.ok) {
      setErrorMsg(result.message ?? "Erro ao salvar rascunho.");
      return;
    }
    fechar();
  };

  const enviarFeedback = async () => {
    setSaving(true);
    setErrorMsg(null);

    const result = editing
      ? await atualizarRascunho(editing.id, form)
      : await criarFeedback(form);

    if (!result.ok) {
      setSaving(false);
      setErrorMsg(result.message ?? "Erro ao salvar feedback.");
      return;
    }

    const feedbackId = editing ? editing.id : (result as { ok: true; id?: number }).id;
    if (!feedbackId) {
      setSaving(false);
      setErrorMsg("Falha ao identificar feedback para envio.");
      return;
    }

    const submitRes = await submeterFeedback(feedbackId);
    setSaving(false);

    if (!submitRes.ok) {
      setErrorMsg(submitRes.message ?? "Erro ao enviar feedback.");
      return;
    }

    fechar();
  };

  return (
    <DashboardLayout title="Feedbacks" subtitle="Registro de feedbacks de performance">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            Feedbacks de Performance
            {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Carregando feedbacks" />}
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            {feedbacks.length} registro{feedbacks.length === 1 ? "" : "s"} — pontos fortes, melhorias e planos de ação
          </p>
        </div>
        <Button size="sm" className="h-8 text-xs gap-1.5" onClick={openCreate} title="Registrar novo feedback" aria-label="Registrar novo feedback">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Novo Feedback
        </Button>
      </div>

      <div className="bg-card border border-border rounded-xl p-4 card-shadow mb-4 grid gap-3 md:grid-cols-3">
        <div>
          <Label htmlFor="feedback-search" className="text-xs text-muted-foreground">Buscar colaborador</Label>
          <div className="relative mt-1.5">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="feedback-search"
              placeholder="Nome do colaborador"
              className="pl-9 h-9 text-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Período</Label>
          <Select value={periodoFilter} onValueChange={setPeriodoFilter}>
            <SelectTrigger className="h-9 text-sm mt-1.5"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os períodos</SelectItem>
              {EVALUATION_PERIOD_OPTIONS.map((p) => (
                <SelectItem key={p} value={p}>{p}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Avaliador</Label>
          <Select value={avaliadorFilter} onValueChange={setAvaliadorFilter}>
            <SelectTrigger className="h-9 text-sm mt-1.5"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os avaliadores</SelectItem>
              {funcionarios.map((f) => (
                <SelectItem key={f.id} value={String(f.id)}>{f.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {formOpen && (
        <div className="bg-card border border-border rounded-xl p-4 card-shadow mb-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">
              {editing ? `Editar Feedback (v${editing.version})` : "Novo Feedback"}
            </h3>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={fechar} title="Fechar">
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <Label className="text-xs text-muted-foreground">Colaborador avaliado *</Label>
              <Select
                value={form.collaborator_id ? String(form.collaborator_id) : ""}
                onValueChange={(v) => setForm({ ...form, collaborator_id: Number(v) })}
              >
                <SelectTrigger className="h-9 text-sm mt-1.5"><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {funcionarios
                    .filter((f) => f.id !== form.evaluator_id)
                    .map((f) => (
                      <SelectItem key={f.id} value={String(f.id)}>{f.nome}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Avaliador *</Label>
              <Select
                value={form.evaluator_id ? String(form.evaluator_id) : ""}
                onValueChange={(v) => setForm({ ...form, evaluator_id: Number(v) })}
              >
                <SelectTrigger className="h-9 text-sm mt-1.5"><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {funcionarios
                    .filter((f) => f.id !== form.collaborator_id)
                    .map((f) => (
                      <SelectItem key={f.id} value={String(f.id)}>{f.nome}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Período de avaliação *</Label>
              <Select
                value={form.evaluation_period}
                onValueChange={(v) => setForm({ ...form, evaluation_period: v })}
              >
                <SelectTrigger className="h-9 text-sm mt-1.5"><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {EVALUATION_PERIOD_OPTIONS.map((p) => (
                    <SelectItem key={p} value={p}>{p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label htmlFor="feedback-strengths" className="text-xs text-muted-foreground">
                Pontos Fortes * <span className="text-muted-foreground/70">({form.strengths.length} chars)</span>
              </Label>
              <Textarea
                id="feedback-strengths"
                className="mt-1.5 min-h-[100px] text-sm"
                placeholder="Descreva as competências e comportamentos positivos observados"
                value={form.strengths}
                onChange={(e) => setForm({ ...form, strengths: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="feedback-improvements" className="text-xs text-muted-foreground">
                Oportunidades de Melhoria * <span className="text-muted-foreground/70">({form.improvements.length} chars)</span>
              </Label>
              <Textarea
                id="feedback-improvements"
                className="mt-1.5 min-h-[100px] text-sm"
                placeholder="Descreva comportamentos ou habilidades a desenvolver"
                value={form.improvements}
                onChange={(e) => setForm({ ...form, improvements: e.target.value })}
              />
            </div>
          </div>

          <div className="border-t border-border pt-3">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Plano de Ação</h4>
              <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={addAcao} title="Adicionar nova ação">
                <Plus className="h-3 w-3" /> Adicionar ação
              </Button>
            </div>

            {form.action_plans.length === 0 && (
              <p className="text-xs text-muted-foreground py-2">Nenhuma ação adicionada. Para enviar o feedback é necessário ao menos uma ação com prazo.</p>
            )}

            <div className="space-y-2">
              {form.action_plans.map((acao, idx) => (
                <div key={idx} className="grid gap-2 md:grid-cols-[1fr_180px_200px_auto] items-end bg-muted/20 p-2 rounded-lg">
                  <div>
                    <Label className="text-[11px] text-muted-foreground">Ação</Label>
                    <Input
                      className="h-8 text-xs mt-1"
                      placeholder="Descrição da ação"
                      value={acao.action}
                      onChange={(e) => updateAcao(idx, { action: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-muted-foreground">Prazo</Label>
                    <Input
                      type="date"
                      className="h-8 text-xs mt-1"
                      value={acao.due_date}
                      onChange={(e) => updateAcao(idx, { due_date: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-muted-foreground">Responsável</Label>
                    <Select
                      value={acao.responsible_id ? String(acao.responsible_id) : "none"}
                      onValueChange={(v) => updateAcao(idx, { responsible_id: v === "none" ? null : Number(v) })}
                    >
                      <SelectTrigger className="h-8 text-xs mt-1"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Não definido</SelectItem>
                        {funcionarios.map((f) => (
                          <SelectItem key={f.id} value={String(f.id)}>{f.nome}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-[11px]"
                    onClick={() => removeAcao(idx)}
                    title="Remover ação"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          {errorMsg && <p className="text-xs text-danger">{errorMsg}</p>}

          <div className="flex gap-2 pt-1">
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs gap-1"
              onClick={() => void salvarRascunho()}
              disabled={saving}
              title="Salvar como rascunho"
            >
              <FileText className="h-3.5 w-3.5" /> Salvar Rascunho
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs gap-1"
              onClick={() => setConfirmSubmitId(-1)}
              disabled={saving}
              title="Enviar feedback oficialmente"
            >
              <Send className="h-3.5 w-3.5" /> Enviar Feedback
            </Button>
            <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={fechar} disabled={saving} title="Cancelar">Cancelar</Button>
          </div>
        </div>
      )}

      {feedbacks.length === 0 && !loading && !formOpen && (
        <div className="bg-card border border-border rounded-xl p-8 card-shadow text-center">
          <MessageSquare className="h-8 w-8 mx-auto mb-2 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-foreground">Nenhum feedback registrado</h3>
          <p className="text-xs text-muted-foreground mt-1">Clique em "Novo Feedback" para registrar o primeiro feedback de performance.</p>
        </div>
      )}

      <div className="space-y-4">
        {agrupado.map(([periodo, items]) => (
          <div key={periodo} className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-1">{periodo}</h3>
            <div className="grid gap-2 md:grid-cols-2">
              {items.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDetailId(f.id)}
                  className="text-left bg-card border border-border rounded-xl p-3 card-shadow hover:border-foreground/30 transition-colors"
                  title="Ver detalhes do feedback"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Badge variant={f.status === "submitted" ? "default" : "secondary"} className="text-[10px]">
                        {f.status === "submitted" ? "Enviado" : "Rascunho"}
                      </Badge>
                      {f.version > 1 && <span className="text-[10px] text-muted-foreground">v{f.version}</span>}
                    </div>
                    <span className="text-[10px] text-muted-foreground">{dtHora(f.data_criacao)}</span>
                  </div>
                  <h4 className="text-sm font-semibold text-foreground">{f.collaborator_nome ?? `Colaborador #${f.collaborator_id}`}</h4>
                  <p className="text-[11px] text-muted-foreground">Avaliador: {f.evaluator_nome ?? `#${f.evaluator_id}`}</p>
                  <p className="text-xs text-muted-foreground mt-2 line-clamp-2">{truncar(f.strengths, 160)}</p>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/60">
                    <span className="text-[11px] text-muted-foreground">
                      {f.action_plans.length} ação{f.action_plans.length === 1 ? "" : "ões"}
                    </span>
                    {f.status === "draft" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 text-[10px] px-2"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(f);
                        }}
                        title="Editar rascunho"
                      >
                        <PencilLine className="h-2.5 w-2.5 mr-1" /> Editar
                      </Button>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {detail && (
        <AlertDialog open onOpenChange={(open) => !open && setDetailId(null)}>
          <AlertDialogContent className="max-w-3xl">
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                Feedback — {detail.collaborator_nome ?? `Colaborador #${detail.collaborator_id}`}
                <Badge variant={detail.status === "submitted" ? "default" : "secondary"} className="text-[10px]">
                  {detail.status === "submitted" ? "Enviado" : "Rascunho"}
                </Badge>
              </AlertDialogTitle>
              <AlertDialogDescription>
                Avaliador: {detail.evaluator_nome ?? `#${detail.evaluator_id}`} · Período: {detail.evaluation_period} · v{detail.version}
              </AlertDialogDescription>
            </AlertDialogHeader>

            <div className="space-y-3 max-h-[60vh] overflow-y-auto">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Pontos Fortes</h4>
                <p className="text-sm text-foreground whitespace-pre-wrap">{detail.strengths ?? "-"}</p>
              </div>
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Oportunidades de Melhoria</h4>
                <p className="text-sm text-foreground whitespace-pre-wrap">{detail.improvements ?? "-"}</p>
              </div>
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Plano de Ação</h4>
                {detail.action_plans.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhuma ação registrada.</p>
                ) : (
                  <ul className="space-y-1">
                    {detail.action_plans.map((p) => (
                      <li key={p.id} className="flex items-start gap-2 bg-muted/20 p-2 rounded-md">
                        <Checkbox
                          checked={p.completed}
                          onCheckedChange={(checked) => void atualizarAcao(p.id, { completed: checked === true })}
                          aria-label={`Marcar ação como concluída: ${p.action}`}
                          className="mt-0.5"
                        />
                        <div className="flex-1">
                          <p className={`text-sm ${p.completed ? "line-through text-muted-foreground" : "text-foreground"}`}>{p.action}</p>
                          <p className="text-[11px] text-muted-foreground">
                            Prazo: {dt(p.due_date)} · Responsável: {p.responsavel_nome ?? "Não definido"}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <AlertDialogFooter>
              <AlertDialogCancel>Fechar</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      <AlertDialog open={confirmSubmitId !== null} onOpenChange={(open) => !open && setConfirmSubmitId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enviar feedback oficialmente?</AlertDialogTitle>
            <AlertDialogDescription>
              Após o envio, o feedback não poderá mais ser editado. O colaborador será notificado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmSubmitId(null);
                void enviarFeedback();
              }}
            >
              Enviar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
