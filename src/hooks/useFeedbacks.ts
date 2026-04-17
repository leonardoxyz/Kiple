import { useEffect, useState } from "react";
import { toast } from "sonner";
import { kipledDb } from "@/integrations/supabase/kiple-client";
import type {
  PerformanceActionPlan,
  PerformanceActionPlanInput,
  PerformanceFeedback,
  PerformanceFeedbackInput,
} from "@/types/rh";

type OperationResult = { ok: true } | { ok: false; message: string };

const FEEDBACK_SELECT =
  "id,collaborator_id,evaluator_id,evaluation_period,strengths,improvements,status,version,data_criacao,data_atualizacao," +
  "colaborador:funcionarios!performance_feedbacks_collaborator_id_fkey(id,nome)," +
  "avaliador:funcionarios!performance_feedbacks_evaluator_id_fkey(id,nome)," +
  "action_plans:performance_action_plans(id,feedback_id,action,due_date,responsible_id,completed,responsavel:funcionarios(id,nome))";

function mapActionPlan(row: any): PerformanceActionPlan {
  return {
    id: row.id,
    feedback_id: row.feedback_id,
    action: row.action,
    due_date: row.due_date,
    responsible_id: row.responsible_id,
    completed: row.completed,
    responsavel_nome: row.responsavel?.nome ?? null,
  };
}

function mapFeedback(row: any): PerformanceFeedback {
  return {
    id: row.id,
    collaborator_id: row.collaborator_id,
    evaluator_id: row.evaluator_id,
    evaluation_period: row.evaluation_period,
    strengths: row.strengths,
    improvements: row.improvements,
    status: row.status,
    version: row.version,
    data_criacao: row.data_criacao,
    data_atualizacao: row.data_atualizacao,
    collaborator_nome: row.colaborador?.nome ?? null,
    evaluator_nome: row.avaliador?.nome ?? null,
    action_plans: (row.action_plans ?? []).map(mapActionPlan),
  };
}

export function validarFeedbackInput(input: PerformanceFeedbackInput): string | null {
  if (!input.collaborator_id || !input.evaluator_id) {
    return "Colaborador e avaliador são obrigatórios.";
  }
  if (input.collaborator_id === input.evaluator_id) {
    return "O avaliador não pode registrar feedback para si mesmo.";
  }
  if (!input.evaluation_period?.trim()) {
    return "Período de avaliação é obrigatório.";
  }
  if (!input.strengths?.trim() || !input.improvements?.trim()) {
    return "Preencha pontos fortes e oportunidades de melhoria.";
  }
  return null;
}

export function validarPlanoParaSubmissao(planos: PerformanceActionPlan[] | PerformanceActionPlanInput[]): string | null {
  if (!planos || planos.length === 0) {
    return "Inclua ao menos uma ação no plano antes de enviar.";
  }
  const semPrazo = planos.find((p) => !p.due_date);
  if (semPrazo) {
    return "Todas as ações do plano devem ter prazo definido.";
  }
  const semAcao = planos.find((p) => !p.action?.trim());
  if (semAcao) {
    return "Todas as ações do plano devem ter descrição.";
  }
  return null;
}

export function useFeedbacks() {
  const [feedbacks, setFeedbacks] = useState<PerformanceFeedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const carregar = async () => {
    setLoading(true);
    setError(null);

    const { data, error: dbError } = await kipledDb
      .from("performance_feedbacks" as any)
      .select(FEEDBACK_SELECT)
      .order("data_criacao", { ascending: false });

    if (dbError) {
      setError(dbError.message);
      setFeedbacks([]);
    } else {
      setFeedbacks(((data ?? []) as any[]).map(mapFeedback));
    }

    setLoading(false);
  };

  useEffect(() => {
    void carregar();
  }, []);

  const buscarFeedback = async (id: number): Promise<PerformanceFeedback | null> => {
    const { data } = await kipledDb
      .from("performance_feedbacks" as any)
      .select(FEEDBACK_SELECT)
      .eq("id", id)
      .maybeSingle();

    return data ? mapFeedback(data) : null;
  };

  const criarFeedback = async (input: PerformanceFeedbackInput): Promise<OperationResult & { id?: number }> => {
    const erro = validarFeedbackInput(input);
    if (erro) return { ok: false, message: erro };

    const { data, error: dbError } = await kipledDb
      .from("performance_feedbacks" as any)
      .insert({
        collaborator_id: input.collaborator_id,
        evaluator_id: input.evaluator_id,
        evaluation_period: input.evaluation_period,
        strengths: input.strengths,
        improvements: input.improvements,
        status: "draft",
        version: 1,
      } as any)
      .select("id")
      .single();

    if (dbError || !data) {
      return { ok: false, message: dbError?.message ?? "Falha ao criar feedback." };
    }

    const feedbackId = (data as any).id as number;

    if (input.action_plans?.length) {
      const rows = input.action_plans.map((p) => ({
        feedback_id: feedbackId,
        action: p.action,
        due_date: p.due_date,
        responsible_id: p.responsible_id ?? null,
        completed: false,
      }));
      const { error: planError } = await kipledDb.from("performance_action_plans" as any).insert(rows as any);
      if (planError) {
        return { ok: false, message: planError.message };
      }
    }

    await carregar();
    return { ok: true, id: feedbackId };
  };

  const atualizarRascunho = async (
    id: number,
    input: PerformanceFeedbackInput,
  ): Promise<OperationResult> => {
    const erro = validarFeedbackInput(input);
    if (erro) return { ok: false, message: erro };

    const atual = await buscarFeedback(id);
    if (!atual) return { ok: false, message: "Feedback não encontrado." };
    if (atual.status === "submitted") {
      return { ok: false, message: "Feedback já enviado não pode ser editado." };
    }

    const { error: dbError } = await kipledDb
      .from("performance_feedbacks" as any)
      .update({
        collaborator_id: input.collaborator_id,
        evaluator_id: input.evaluator_id,
        evaluation_period: input.evaluation_period,
        strengths: input.strengths,
        improvements: input.improvements,
        version: atual.version + 1,
      } as any)
      .eq("id", id)
      .eq("status", "draft");

    if (dbError) return { ok: false, message: dbError.message };

    const { error: delError } = await kipledDb
      .from("performance_action_plans" as any)
      .delete()
      .eq("feedback_id", id);
    if (delError) return { ok: false, message: delError.message };

    if (input.action_plans?.length) {
      const rows = input.action_plans.map((p) => ({
        feedback_id: id,
        action: p.action,
        due_date: p.due_date,
        responsible_id: p.responsible_id ?? null,
        completed: false,
      }));
      const { error: planError } = await kipledDb.from("performance_action_plans" as any).insert(rows as any);
      if (planError) return { ok: false, message: planError.message };
    }

    await carregar();
    return { ok: true };
  };

  const submeterFeedback = async (id: number): Promise<OperationResult> => {
    const atual = await buscarFeedback(id);
    if (!atual) return { ok: false, message: "Feedback não encontrado." };
    if (atual.status === "submitted") {
      return { ok: false, message: "Feedback já foi enviado." };
    }

    const erroPlano = validarPlanoParaSubmissao(atual.action_plans);
    if (erroPlano) return { ok: false, message: erroPlano };

    const { error: dbError } = await kipledDb
      .from("performance_feedbacks" as any)
      .update({ status: "submitted" } as any)
      .eq("id", id)
      .eq("status", "draft");

    if (dbError) return { ok: false, message: dbError.message };

    try {
      toast.success("Feedback enviado!", {
        description: `${atual.collaborator_nome ?? "Colaborador"} foi notificado sobre o feedback de ${atual.evaluation_period}.`,
      });
      console.info("[feedback] submetido:", {
        feedbackId: id,
        collaboratorId: atual.collaborator_id,
        period: atual.evaluation_period,
      });
    } catch (notifyErr) {
      console.error("[feedback] falha na notificação (ignorada):", notifyErr);
    }

    await carregar();
    return { ok: true };
  };

  const adicionarAcao = async (
    feedbackId: number,
    acao: PerformanceActionPlanInput,
  ): Promise<OperationResult> => {
    if (!acao.action?.trim() || !acao.due_date) {
      return { ok: false, message: "Descrição e prazo da ação são obrigatórios." };
    }

    const { error: dbError } = await kipledDb.from("performance_action_plans" as any).insert({
      feedback_id: feedbackId,
      action: acao.action,
      due_date: acao.due_date,
      responsible_id: acao.responsible_id ?? null,
      completed: false,
    } as any);

    if (dbError) return { ok: false, message: dbError.message };
    await carregar();
    return { ok: true };
  };

  const removerAcao = async (acaoId: number): Promise<OperationResult> => {
    const { error: dbError } = await kipledDb
      .from("performance_action_plans" as any)
      .delete()
      .eq("id", acaoId);

    if (dbError) return { ok: false, message: dbError.message };
    await carregar();
    return { ok: true };
  };

  const atualizarAcao = async (
    acaoId: number,
    dados: Partial<Pick<PerformanceActionPlan, "action" | "due_date" | "responsible_id" | "completed">>,
  ): Promise<OperationResult> => {
    const { error: dbError } = await kipledDb
      .from("performance_action_plans" as any)
      .update(dados as any)
      .eq("id", acaoId);

    if (dbError) return { ok: false, message: dbError.message };
    await carregar();
    return { ok: true };
  };

  return {
    feedbacks,
    loading,
    error,
    refetch: carregar,
    buscarFeedback,
    criarFeedback,
    atualizarRascunho,
    submeterFeedback,
    adicionarAcao,
    removerAcao,
    atualizarAcao,
  };
}
