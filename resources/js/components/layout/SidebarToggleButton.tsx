import { useUI } from '@/stores'
import { Menu } from 'lucide-react'

/** The hamburger affordance that opens the left sidebar drawer below `lg`. */
export function SidebarToggleButton() {
    const { toggleLeftSidebar } = useUI()

    return (
        <button
            onClick={toggleLeftSidebar}
            className="p-1.5 rounded text-text-muted hover:text-text-primary hover:bg-fifth"
            title="Open sidebar"
        >
            <Menu className="w-5 h-5" />
        </button>
    )
}
