import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  fieldClassName?: string;
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string;
  label: string;
  fieldClassName?: string;
}

const labelClassName = 'block text-xs font-bold text-white/60 mb-2';

/** Keep input names visible after their placeholder disappears. */
export function LabeledInput({ id, label, fieldClassName, ...input }: InputProps) {
  return (
    <div className={`min-w-0 ${fieldClassName ?? ''}`}>
      <label htmlFor={id} className={labelClassName}>
        {label}
      </label>
      <input {...input} id={id} className={`min-w-0 w-full ${input.className ?? ''}`} />
    </div>
  );
}

/** Associate multiline input with a persistent visible label. */
export function LabeledTextarea({ id, label, fieldClassName, ...input }: TextareaProps) {
  return (
    <div className={`min-w-0 ${fieldClassName ?? ''}`}>
      <label htmlFor={id} className={labelClassName}>
        {label}
      </label>
      <textarea {...input} id={id} className={`min-w-0 w-full ${input.className ?? ''}`} />
    </div>
  );
}
