import * as React from 'react'
import { cn } from '@/lib/utils'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'destructive' | 'outline' | 'ghost'
  size?: 'default' | 'sm' | 'lg'
}

export function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonProps) {
  const variants = {
    default:
      'bg-primary text-primary-foreground shadow-soft hover:bg-primary/90 active:scale-[0.99]',
    destructive:
      'bg-destructive text-destructive-foreground shadow-soft hover:bg-destructive/90 active:scale-[0.99]',
    outline:
      'border border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50 active:scale-[0.99]',
    ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  }
  const sizes = {
    default: 'h-10 px-4 text-sm',
    sm: 'h-9 px-3 text-xs',
    lg: 'h-11 px-6 text-sm',
  }

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:pointer-events-none disabled:opacity-60',
        sizes[size],
        variants[variant],
        className,
      )}
      {...props}
    />
  )
}
