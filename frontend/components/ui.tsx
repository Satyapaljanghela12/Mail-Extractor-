import { cva, type VariantProps } from 'class-variance-authority'
import { Slot, Dialog } from 'radix-ui'
import { twMerge } from 'tailwind-merge'
import { clsx } from 'clsx'
import { X } from 'lucide-react'
import type { ComponentProps } from 'react'
const button = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-violet-500 disabled:opacity-45 disabled:pointer-events-none shrink-0 [&_svg]:size-4',
  {
    variants: {
      variant: {
        default: 'bg-[#6555df] text-white hover:bg-[#5844d3] shadow-sm',
        outline: 'bg-white border border-[#dfe1ea] hover:bg-slate-50 text-[#394259] shadow-xs',
        ghost: 'hover:bg-[#f0f1f8] text-[#667085]',
      },
      size: { default: 'h-10 px-4', sm: 'h-9 px-3', icon: 'size-9' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)
export function Button({
  asChild,
  className,
  variant,
  size,
  ...props
}: ComponentProps<'button'> & VariantProps<typeof button> & { asChild?: boolean }) {
  const Tag = asChild ? Slot.Root : 'button'
  return <Tag className={twMerge(clsx(button({ variant, size }), className))} {...props} />
}
export function Sheet({
  title,
  actions,
  children,
  onClose,
}: {
  title: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
  onClose: () => void
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-slate-950/30 z-40" />
        <Dialog.Content aria-describedby={undefined} className="sheet">
          <header>
            <Dialog.Title>{title}</Dialog.Title>
            {actions}
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
