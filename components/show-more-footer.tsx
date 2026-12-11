import { Button } from "@/components/ui/button"

export const ROWS_PER_PAGE = 10

type ShowMoreFooterProps = {
  shown: number
  total: number
  onShowMore: () => void
}

export function ShowMoreFooter({ shown, total, onShowMore }: ShowMoreFooterProps) {
  if (total <= shown) return null

  return (
    <div className="flex flex-col items-center justify-between gap-2 border-t px-4 py-3 sm:flex-row">
      <p className="text-sm text-muted-foreground">
        Showing {shown} of {total}
      </p>
      <Button variant="outline" size="sm" onClick={onShowMore}>
        Show more
      </Button>
    </div>
  )
}
