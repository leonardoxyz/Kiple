-- Módulo de Feedback de Performance — PBI #79115

DO $$ BEGIN
  CREATE TYPE public.feedback_status AS ENUM ('draft', 'submitted');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.performance_feedbacks (
  id                BIGSERIAL PRIMARY KEY,
  collaborator_id   BIGINT NOT NULL REFERENCES public.funcionarios(id) ON DELETE RESTRICT,
  evaluator_id      BIGINT NOT NULL REFERENCES public.funcionarios(id) ON DELETE RESTRICT,
  evaluation_period TEXT NOT NULL,
  strengths         TEXT,
  improvements      TEXT,
  status            public.feedback_status NOT NULL DEFAULT 'draft',
  version           INTEGER NOT NULL DEFAULT 1,
  data_criacao      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  data_atualizacao  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT pf_no_self_feedback CHECK (collaborator_id != evaluator_id)
);

CREATE TABLE IF NOT EXISTS public.performance_action_plans (
  id               BIGSERIAL PRIMARY KEY,
  feedback_id      BIGINT NOT NULL REFERENCES public.performance_feedbacks(id) ON DELETE CASCADE,
  action           TEXT NOT NULL,
  due_date         DATE NOT NULL,
  responsible_id   BIGINT NULL REFERENCES public.funcionarios(id) ON DELETE SET NULL,
  completed        BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_pf_collaborator ON public.performance_feedbacks(collaborator_id);
CREATE INDEX IF NOT EXISTS idx_pf_evaluator ON public.performance_feedbacks(evaluator_id);
CREATE INDEX IF NOT EXISTS idx_pf_period ON public.performance_feedbacks(evaluation_period);
CREATE INDEX IF NOT EXISTS idx_pap_feedback_id ON public.performance_action_plans(feedback_id);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='performance_feedbacks_set_data_atualizacao') THEN
    CREATE TRIGGER performance_feedbacks_set_data_atualizacao
      BEFORE UPDATE ON public.performance_feedbacks
      FOR EACH ROW EXECUTE FUNCTION public.set_data_atualizacao();
  END IF;
END $$;

ALTER TABLE public.performance_feedbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_action_plans ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='performance_feedbacks' AND policyname='auth_all_performance_feedbacks') THEN
    CREATE POLICY auth_all_performance_feedbacks ON public.performance_feedbacks FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='performance_action_plans' AND policyname='auth_all_performance_action_plans') THEN
    CREATE POLICY auth_all_performance_action_plans ON public.performance_action_plans FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;
