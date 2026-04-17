import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const mockState: {
  rows: any[];
  actionRows: any[];
  nextId: number;
} = { rows: [], actionRows: [], nextId: 1 };

vi.mock("@/integrations/supabase/kiple-client", () => {
  const makeSelect = (result: any) => {
    const q: any = {
      eq: () => q,
      order: () => q,
      maybeSingle: async () => ({ data: result.single ?? null, error: null }),
      single: async () => ({ data: result.single ?? null, error: null }),
      then: (resolve: any) => resolve({ data: result.list ?? [], error: null }),
    };
    return q;
  };

  return {
    kipledDb: {
      from: (table: string) => ({
        select: (_cols?: string) => {
          if (table === "performance_feedbacks") {
            return makeSelect({ list: mockState.rows, single: mockState.rows[0] ?? null });
          }
          if (table === "performance_action_plans") {
            return makeSelect({ list: mockState.actionRows });
          }
          return makeSelect({ list: [] });
        },
        insert: (payload: any) => ({
          select: () => ({
            single: async () => {
              const items = Array.isArray(payload) ? payload : [payload];
              if (table === "performance_feedbacks") {
                const id = mockState.nextId++;
                const row = { id, action_plans: [], ...items[0] };
                mockState.rows.push(row);
                return { data: row, error: null };
              }
              return { data: null, error: null };
            },
          }),
          then: async (resolve: any) => {
            const items = Array.isArray(payload) ? payload : [payload];
            if (table === "performance_feedbacks") {
              const id = mockState.nextId++;
              mockState.rows.push({ id, action_plans: [], ...items[0] });
            } else if (table === "performance_action_plans") {
              for (const p of items) {
                const pid = mockState.nextId++;
                mockState.actionRows.push({ id: pid, ...p });
                const parent = mockState.rows.find((r) => r.id === p.feedback_id);
                if (parent) parent.action_plans.push({ id: pid, ...p });
              }
            }
            return resolve({ error: null });
          },
        }),
        update: (patch: any) => {
          const builder: any = {
            eq: (_col: string, _val: any) => builder,
            then: async (resolve: any) => {
              if (table === "performance_feedbacks") {
                for (const r of mockState.rows) Object.assign(r, patch);
              } else if (table === "performance_action_plans") {
                for (const a of mockState.actionRows) Object.assign(a, patch);
              }
              return resolve({ error: null });
            },
          };
          return builder;
        },
        delete: () => {
          const builder: any = {
            eq: (col: string, val: any) => {
              if (table === "performance_action_plans") {
                mockState.actionRows = mockState.actionRows.filter((a) => a[col] !== val);
                for (const r of mockState.rows) {
                  r.action_plans = (r.action_plans ?? []).filter((a: any) => a[col] !== val);
                }
              }
              return builder;
            },
            then: async (resolve: any) => resolve({ error: null }),
          };
          return builder;
        },
      }),
    },
  };
});

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import {
  useFeedbacks,
  validarFeedbackInput,
  validarPlanoParaSubmissao,
} from "@/hooks/useFeedbacks";
import type { PerformanceFeedbackInput, PerformanceActionPlanInput } from "@/types/rh";

const baseInput: PerformanceFeedbackInput = {
  collaborator_id: 1,
  evaluator_id: 2,
  evaluation_period: "Q1 2026",
  strengths: "Bom trabalho",
  improvements: "Melhorar comunicação",
  action_plans: [],
};

const acaoValida: PerformanceActionPlanInput = {
  action: "Participar de curso",
  due_date: "2026-06-30",
  responsible_id: null,
};

beforeEach(() => {
  mockState.rows = [];
  mockState.actionRows = [];
  mockState.nextId = 1;
  vi.clearAllMocks();
});

describe("validarFeedbackInput (regras de negócio)", () => {
  it("rejeita feedback com colaborador igual ao avaliador", () => {
    const erro = validarFeedbackInput({ ...baseInput, collaborator_id: 1, evaluator_id: 1 });
    expect(erro).toMatch(/não pode registrar feedback para si mesmo/i);
  });

  it("rejeita feedback sem colaborador ou avaliador", () => {
    expect(validarFeedbackInput({ ...baseInput, collaborator_id: 0 })).toBeTruthy();
    expect(validarFeedbackInput({ ...baseInput, evaluator_id: 0 })).toBeTruthy();
  });

  it("rejeita feedback sem período de avaliação", () => {
    const erro = validarFeedbackInput({ ...baseInput, evaluation_period: "" });
    expect(erro).toMatch(/período/i);
  });

  it("rejeita feedback sem pontos fortes ou melhorias", () => {
    expect(validarFeedbackInput({ ...baseInput, strengths: "" })).toBeTruthy();
    expect(validarFeedbackInput({ ...baseInput, improvements: "" })).toBeTruthy();
  });

  it("aceita feedback válido", () => {
    expect(validarFeedbackInput(baseInput)).toBeNull();
  });
});

describe("validarPlanoParaSubmissao (regras de negócio)", () => {
  it("rejeita submissão sem nenhum plano de ação", () => {
    const erro = validarPlanoParaSubmissao([]);
    expect(erro).toMatch(/ao menos uma ação/i);
  });

  it("rejeita ação sem prazo", () => {
    const erro = validarPlanoParaSubmissao([{ ...acaoValida, due_date: "" }]);
    expect(erro).toMatch(/prazo/i);
  });

  it("rejeita ação sem descrição", () => {
    const erro = validarPlanoParaSubmissao([{ ...acaoValida, action: "" }]);
    expect(erro).toMatch(/descrição/i);
  });

  it("aceita plano com ao menos uma ação válida", () => {
    expect(validarPlanoParaSubmissao([acaoValida])).toBeNull();
  });
});

describe("useFeedbacks (integração com mock db)", () => {
  it("criarFeedback retorna erro quando colaborador === avaliador", async () => {
    const { result } = renderHook(() => useFeedbacks());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let res: any;
    await act(async () => {
      res = await result.current.criarFeedback({ ...baseInput, evaluator_id: 1 });
    });

    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/si mesmo/i);
  });

  it("submeterFeedback falha se não houver plano de ação", async () => {
    mockState.rows.push({
      id: 1,
      collaborator_id: 1,
      evaluator_id: 2,
      evaluation_period: "Q1 2026",
      strengths: "s",
      improvements: "i",
      status: "draft",
      version: 1,
      action_plans: [],
    });

    const { result } = renderHook(() => useFeedbacks());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let res: any;
    await act(async () => {
      res = await result.current.submeterFeedback(1);
    });

    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/ao menos uma ação/i);
  });

  it("submeterFeedback falha se ação não tiver due_date", async () => {
    mockState.rows.push({
      id: 2,
      collaborator_id: 1,
      evaluator_id: 2,
      evaluation_period: "Q1 2026",
      strengths: "s",
      improvements: "i",
      status: "draft",
      version: 1,
      action_plans: [{ id: 11, action: "X", due_date: "", responsible_id: null, completed: false }],
    });

    const { result } = renderHook(() => useFeedbacks());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let res: any;
    await act(async () => {
      res = await result.current.submeterFeedback(2);
    });

    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/prazo/i);
  });

  it("atualizarRascunho falha em feedback submitted", async () => {
    mockState.rows.push({
      id: 3,
      collaborator_id: 1,
      evaluator_id: 2,
      evaluation_period: "Q1 2026",
      strengths: "s",
      improvements: "i",
      status: "submitted",
      version: 1,
      action_plans: [],
    });

    const { result } = renderHook(() => useFeedbacks());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let res: any;
    await act(async () => {
      res = await result.current.atualizarRascunho(3, baseInput);
    });

    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/já enviado/i);
  });

  it("submeterFeedback já submitted retorna erro", async () => {
    mockState.rows.push({
      id: 4,
      collaborator_id: 1,
      evaluator_id: 2,
      evaluation_period: "Q1 2026",
      strengths: "s",
      improvements: "i",
      status: "submitted",
      version: 1,
      action_plans: [{ id: 22, action: "X", due_date: "2026-06-30", responsible_id: null, completed: false }],
    });

    const { result } = renderHook(() => useFeedbacks());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let res: any;
    await act(async () => {
      res = await result.current.submeterFeedback(4);
    });

    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/já foi enviado/i);
  });
});
