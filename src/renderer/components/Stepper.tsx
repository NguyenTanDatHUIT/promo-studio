import { Icon } from './Icon';

export interface StepperStep {
  id: string;
  label: string;
}

export interface StepperProps {
  steps: readonly StepperStep[];
  currentIndex: number;
  onStepClick?: (index: number) => void;
  ariaLabel?: string;
}

export function Stepper({ steps, currentIndex, onStepClick, ariaLabel }: StepperProps) {
  return (
    <nav aria-label={ariaLabel}>
      <ol className="stepper">
        {steps.map((step, index) => {
          const state =
            index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'upcoming';
          const clickable = Boolean(onStepClick && index <= currentIndex);

          return (
            <li key={step.id} className="stepper__item" data-state={state}>
              <button
                type="button"
                className={`stepper__btn ${clickable ? 'stepper__btn--clickable' : ''}`}
                aria-current={state === 'current' ? 'step' : undefined}
                disabled={!clickable}
                onClick={() => {
                  if (clickable && onStepClick) {
                    onStepClick(index);
                  }
                }}
              >
                <span className="stepper__circle" aria-hidden="true">
                  {state === 'done' ? <Icon name="check" size={14} /> : index + 1}
                </span>
                <span>{step.label}</span>
              </button>
              {index < steps.length - 1 && <span className="stepper__line" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
