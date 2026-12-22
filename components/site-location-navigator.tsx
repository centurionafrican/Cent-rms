"use client"

import { ArrowLeft, Building2, MapPin } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

export interface SiteLocationGroup {
  name: string
  count: number
  sites: { id: number; name: string; count: number }[]
}

interface SiteLocationNavigatorProps {
  groups: SiteLocationGroup[]
  selectedLocation: string | null
  selectedSiteId: number | null
  onSelectLocation: (name: string) => void
  onSelectSite: (id: number) => void
  onBackToLocations: () => void
  onBackToSites: () => void
}

export function SiteLocationNavigator({
  groups,
  selectedLocation,
  selectedSiteId,
  onSelectLocation,
  onSelectSite,
  onBackToLocations,
  onBackToSites,
}: SiteLocationNavigatorProps) {
  const location = groups.find((group) => group.name === selectedLocation)
  const site = location?.sites.find((item) => item.id === selectedSiteId)

  if (!selectedLocation) {
    return (
      <section aria-label="Locations" className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Locations</h2>
          <p className="text-sm text-muted-foreground">Choose a location to view its sites.</p>
        </div>
        {groups.length === 0 ? (
          <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No locations with records found.</CardContent></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {groups.map((group) => (
              <button
                key={group.name}
                type="button"
                onClick={() => onSelectLocation(group.name)}
                className="rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                aria-label={`${group.name}: ${group.sites.length} sites, ${group.count} records`}
              >
                <Card className="h-full transition-colors hover:border-primary/50 hover:bg-muted/40">
                  <CardContent className="flex items-center justify-between gap-4 p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><MapPin className="h-5 w-5" /></span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{group.name}</span>
                        <span className="block text-sm text-muted-foreground">{group.sites.length} {group.sites.length === 1 ? "site" : "sites"}</span>
                      </span>
                    </div>
                    <Badge variant="secondary">{group.count}</Badge>
                  </CardContent>
                </Card>
              </button>
            ))}
          </div>
        )}
      </section>
    )
  }

  if (!selectedSiteId) {
    return (
      <section aria-label={`Sites in ${selectedLocation}`} className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="ghost" size="sm" onClick={onBackToLocations}><ArrowLeft className="mr-2 h-4 w-4" />Locations</Button>
          <div>
            <h2 className="text-lg font-semibold">{selectedLocation}</h2>
            <p className="text-sm text-muted-foreground">Choose a site to view its records.</p>
          </div>
        </div>
        {!location?.sites.length ? (
          <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No sites with records found.</CardContent></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {location.sites.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSite(item.id)}
                className="rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                aria-label={`${item.name}: ${item.count} records`}
              >
                <Card className="h-full transition-colors hover:border-primary/50 hover:bg-muted/40">
                  <CardContent className="flex items-center justify-between gap-4 p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground"><Building2 className="h-5 w-5" /></span>
                      <span className="truncate font-semibold">{item.name}</span>
                    </div>
                    <Badge variant="secondary">{item.count}</Badge>
                  </CardContent>
                </Card>
              </button>
            ))}
          </div>
        )}
      </section>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="ghost" size="sm" onClick={onBackToSites}><ArrowLeft className="mr-2 h-4 w-4" />{selectedLocation} sites</Button>
      <div aria-current="page">
        <h2 className="font-semibold">{site?.name ?? "Selected site"}</h2>
        <p className="text-sm text-muted-foreground">Records assigned to this site</p>
      </div>
    </div>
  )
}
