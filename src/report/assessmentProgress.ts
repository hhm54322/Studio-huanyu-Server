// The public status contains only a coarse processing stage, never a diagnosis,
// patient identity, source, model name, price or predicted completion time.
const steps = ['preparing', 'planning', 'writing', 'checking'] as const
export type AssessmentStep = (typeof steps)[number]
export type ProgressCallback = (step: AssessmentStep) => Promise<void>

export function jobStep(result: unknown): AssessmentStep {
  const step = (result as { step?: unknown })?.step
  return steps.find((s) => s === step) ?? 'preparing'
}
