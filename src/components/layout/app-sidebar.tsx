"use client";

import { useAuth } from "@/hooks/use-auth";
import { useAppStore, type ViewId as StoreViewId } from "@/stores/app-store";
import type { ViewId } from "@/types";
import {
  LayoutDashboard,
  GraduationCap,
  Users,
  BookOpen,
  CalendarCheck,
  ClipboardList,
  FileText,
  Clock,
  DollarSign,
  Receipt,
  CreditCard,
  Briefcase,
  PlaneTakeoff,
  Megaphone,
  MessageSquare,
  Handshake,
  Bot,
  Settings,
  Shield,
  School,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

interface NavItem {
  id: ViewId;
  label: string;
  icon: React.ElementType;
  roles: string[];
  /**
   * Set when the destination exists as a component but is not usable in this
   * build. `setActiveView(<this id>)` has no entry in the dashboard's view map,
   * so clicking the item rendered a blank screen. Rendering it disabled with
   * the reason shown is honest; removing it silently loses the record of what
   * the module set was meant to be.
   */
  unavailable?: string;
}

/** Reason shown for every education/HR module whose API is still a stub. */
const EDUCATION_MODULES_UNAVAILABLE =
  "Not available in this build — the API for this module is not implemented yet.";

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["*"] },
  { id: "students", label: "Students", icon: GraduationCap, roles: ["admin", "teacher"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "employees", label: "Employees", icon: Users, roles: ["admin"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "departments", label: "Departments", icon: School, roles: ["admin"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "programs", label: "Programs", icon: BookOpen, roles: ["admin", "teacher"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "attendance", label: "Attendance", icon: CalendarCheck, roles: ["admin", "teacher"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "assignments", label: "Assignments", icon: ClipboardList, roles: ["admin", "teacher", "student"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "exams", label: "Exams & Results", icon: FileText, roles: ["admin", "teacher", "student"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "schedule", label: "Class Schedule", icon: Clock, roles: ["admin", "teacher", "student"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "finance", label: "Finance", icon: DollarSign, roles: ["admin", "accountant"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "fees", label: "Fee Management", icon: Receipt, roles: ["admin", "accountant", "student"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "salary", label: "Payroll", icon: CreditCard, roles: ["admin", "accountant"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "hrm", label: "HR Management", icon: Briefcase, roles: ["admin"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "leave", label: "Leave Management", icon: PlaneTakeoff, roles: ["admin", "teacher", "employee"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "announcements", label: "Announcements", icon: Megaphone, roles: ["*"] },
  { id: "messages", label: "Messages", icon: MessageSquare, roles: ["*"] },
  { id: "partners", label: "Partners", icon: Handshake, roles: ["admin"], unavailable: EDUCATION_MODULES_UNAVAILABLE },
  { id: "ai-command", label: "AI Assistant", icon: Bot, roles: ["*"] },
  { id: "audit-logs", label: "Audit Logs", icon: Shield, roles: ["admin", "super_admin"] },
  { id: "settings", label: "Settings", icon: Settings, roles: ["admin", "super_admin"] },
];

export function AppSidebar() {
  const { user } = useAuth();
  const { activeView, setActiveView } = useAppStore();
  const userRole = user?.role || "";

  const filteredItems = NAV_ITEMS.filter(
    (item) => item.roles.includes("*") || item.roles.includes(userRole)
  );

  const sections = [
    { label: "Overview", items: filteredItems.filter((i) => ["dashboard"].includes(i.id)) },
    { label: "Academic", items: filteredItems.filter((i) => ["students", "employees", "departments", "programs", "attendance", "assignments", "exams", "schedule"].includes(i.id)) },
    { label: "Finance & HR", items: filteredItems.filter((i) => ["finance", "fees", "salary", "hrm", "leave"].includes(i.id)) },
    { label: "Communication", items: filteredItems.filter((i) => ["announcements", "messages", "partners"].includes(i.id)) },
    { label: "System", items: filteredItems.filter((i) => ["ai-command", "audit-logs", "settings"].includes(i.id)) },
  ];

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="p-3">
        <div className="flex items-center gap-2 px-2 py-1">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white font-bold text-sm">
            ALO
          </div>
          <div className="flex flex-col group-data-[collapsible=icon]:hidden">
            <span className="text-sm font-semibold">ALO Education</span>
            <span className="text-[10px] text-muted-foreground">Management System</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        {sections.map(
          (section) =>
            section.items.length > 0 && (
              <SidebarGroup key={section.label}>
                <SidebarGroupLabel className="text-[10px] uppercase tracking-wider">
                  {section.label}
                </SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = (activeView as string) === item.id;
                      return (
                        <SidebarMenuItem key={item.id}>
                          <SidebarMenuButton
                            isActive={isActive}
                            disabled={Boolean(item.unavailable)}
                            aria-disabled={Boolean(item.unavailable) || undefined}
                            onClick={() => {
                              if (item.unavailable) return;
                              setActiveView(item.id as StoreViewId);
                            }}
                            tooltip={item.unavailable ?? item.label}
                          >
                            <Icon className="h-4 w-4" />
                            <span>{item.label}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )
        )}
      </SidebarContent>
      <SidebarFooter className="p-3 border-t">
        {user && (
          <div className="flex items-center gap-2 px-2 py-1 group-data-[collapsible=icon]:justify-center">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex flex-col min-w-0 group-data-[collapsible=icon]:hidden">
              <span className="text-xs font-medium truncate">{user.name}</span>
              <span className="text-[10px] text-muted-foreground truncate capitalize">{user.role}</span>
            </div>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
