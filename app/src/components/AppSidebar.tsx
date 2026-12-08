import { PAGE_GROUPS, PAGES } from '@/app/navigation'
import { useApp } from '@/app/appState'
import { useSocial } from '@/app/socialState'
import { iconUrl } from '@/coach/gameData'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { BrandMark } from '@/components/BrandMark'
import { cn } from '@/lib/utils'

const CORE_LABEL = { starting: 'Iniciando núcleo…', ready: 'Núcleo listo', offline: 'Núcleo sin conexión' }

export function AppSidebar() {
  const { page, go, version, core } = useApp()
  const social = useSocial()
  // Mensajes sin leer y solicitudes nuevas, al lado de Amigos.
  const friendsBadge = social.totalUnread + social.pendingIncoming
  return (
    <Sidebar collapsible="none" className="h-svh border-r bg-gradient-to-b from-sidebar to-[oklch(0.12_0.016_48)]">
      <SidebarHeader className="px-3 pt-4 pb-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-10 items-center justify-center rounded-xl border border-primary/50 bg-gradient-to-b from-[#3a2716] to-[#22170d] shadow-[inset_0_1px_0_rgb(255_220_150/0.15)]">
            <BrandMark className="size-6 text-primary" />
          </span>
          <div className="min-w-0">
            <div className="font-heading text-base leading-tight font-semibold tracking-wide text-primary">AoE2 Trainer</div>
            <div className="text-[11px] text-muted-foreground">{version ? `Versión ${version}` : 'Coach de Age of Empires II'}</div>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        {PAGE_GROUPS.map((group) => (
          <SidebarGroup key={group.id} className="py-1">
            {group.label ? <SidebarGroupLabel className="font-heading tracking-wider">{group.label}</SidebarGroupLabel> : null}
            <SidebarGroupContent>
              <SidebarMenu>
                {PAGES.filter((p) => p.group === group.id).map((item) => (
                  <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton
                      isActive={page === item.id}
                      onClick={() => go(item.id)}
                      className="h-10 gap-2.5 data-[active=true]:text-primary data-[active=true]:shadow-[inset_3px_0_0_var(--primary)]"
                    >
                      <img
                        src={iconUrl(item.icon)}
                        alt=""
                        draggable={false}
                        className={cn(
                          'size-7 shrink-0 rounded-sm ring-1 ring-black/40 transition-[filter]',
                          page === item.id ? 'ring-primary/70' : 'opacity-85 saturate-75',
                        )}
                      />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                    {item.id === 'friends' && friendsBadge > 0 ? (
                      <SidebarMenuBadge className="top-2.5 rounded-full bg-primary text-primary-foreground">
                        {friendsBadge > 99 ? '99+' : friendsBadge}
                      </SidebarMenuBadge>
                    ) : null}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="px-3 pb-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span
            className={cn(
              'size-2 rounded-full',
              core === 'ready' && 'bg-emerald-400',
              core === 'starting' && 'animate-pulse bg-amber-400',
              core === 'offline' && 'bg-destructive',
            )}
            aria-hidden
          />
          {CORE_LABEL[core]}
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}
