import { apiFetch } from "./api";

export interface GoalProgress {
  current_usd: string;
  remaining_usd: string;
  percent: string;
  achieved: boolean;
  valued_at: string;
  stale: boolean;
}

export interface SavingsGoal {
  id: string;
  name: string;
  target_usd: string;
  is_active: boolean;
  created_at: string;
}

export interface ActiveSavingsGoal extends SavingsGoal {
  progress: GoalProgress | null;
}

export interface GoalsResponse {
  active: ActiveSavingsGoal | null;
  history: SavingsGoal[];
}

export interface SaveGoalParams {
  name: string;
  target_usd: string;
}

interface GoalResponse {
  goal: ActiveSavingsGoal;
}

export function getGoals(
  signal?: AbortSignal,
): Promise<GoalsResponse> {
  return apiFetch<GoalsResponse>("/goals", {
    signal,
    cache: "no-store",
  });
}

export function createGoal(
  params: SaveGoalParams,
): Promise<GoalResponse> {
  return apiFetch<GoalResponse>("/goals", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export function updateGoal(
  goalId: string,
  params: SaveGoalParams,
): Promise<GoalResponse> {
  return apiFetch<GoalResponse>(
    `/goals/${encodeURIComponent(goalId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(params),
    },
  );
}