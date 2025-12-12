"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import {
  Building2,
  LogOut,
  Search,
  RefreshCw,
  Signal,
  SignalHigh,
  SignalLow,
  Clock,
  Edit,
  Trash2,
  Plus,
  Waves,
} from "lucide-react"
import { AssignRoomModal } from "@/components/assign-room-modal"
import { EditDeviceModal } from "@/components/edit-device-modal"
import { useToast } from "@/hooks/use-toast"

interface Device {
  id: string
  mac_address: string
  device_name: string | null
  room_id: string | null
  room_name: string | null
  building: string | null
  floor: number | null
  status: "active" | "inactive" | "maintenance"
  last_seen: string
  created_at: string
}

interface Admin {
  id: string
  email: string
  full_name: string
}

type ConnectionStatus = "online" | "pending" | "idle" | "offline"

export default function AdminDashboard() {
  const [admin, setAdmin] = useState<Admin | null>(null)
  const [devices, setDevices] = useState<Device[]>([])
  const [filteredDevices, setFilteredDevices] = useState<Device[]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [filterStatus, setFilterStatus] = useState<string>("all")
  const [loading, setLoading] = useState(true)
  const [selectedDevice, setSelectedDevice] = useState<Device | null>(null)
  const [editDevice, setEditDevice] = useState<Device | null>(null)
  const [showAssignModal, setShowAssignModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const { toast } = useToast()

  useEffect(() => {
    const adminSession = localStorage.getItem("adminSession")

    if (!adminSession) {
      // Not logged in - redirect to login
      window.location.href = "/admin/login"
      return
    }

    // Parse and verify session
    try {
      const adminData = JSON.parse(adminSession)
      setAdmin(adminData)
    } catch (err) {
      console.error("Invalid session data:", err)
      localStorage.removeItem("adminSession")
      window.location.href = "/admin/login"
    }
  }, [])

  useEffect(() => {
    if (admin) {
      fetchDevices()

      // Set up real-time subscription
      const supabase = createClient()
      const channel = supabase
        .channel("devices-changes")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "devices",
          },
          () => {
            fetchDevices()
          },
        )
        .subscribe()

      // Update last seen times every minute
      const interval = setInterval(() => {
        setDevices((prev) => [...prev])
      }, 60000)

      return () => {
        channel.unsubscribe()
        clearInterval(interval)
      }
    }
  }, [admin])

  useEffect(() => {
    let filtered = devices

    // Apply search filter
    if (searchQuery) {
      filtered = filtered.filter(
        (device) =>
          device.device_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          device.mac_address.toLowerCase().includes(searchQuery.toLowerCase()) ||
          device.room_name?.toLowerCase().includes(searchQuery.toLowerCase()),
      )
    }

    // Apply status filter
    if (filterStatus !== "all") {
      filtered = filtered.filter((device) => {
        const status = getConnectionStatus(device)
        return status === filterStatus
      })
    }

    setFilteredDevices(filtered)
  }, [searchQuery, filterStatus, devices])

  const fetchDevices = async () => {
    const supabase = createClient()
    const { data, error } = await supabase
      .from("devices_with_rooms")
      .select("*")
      .order("created_at", { ascending: false })

    if (error) {
      toast({
        title: "Erreur",
        description: "Échec du chargement des appareils",
        variant: "destructive",
      })
    } else {
      setDevices(data || [])
    }
    setLoading(false)
  }

  const getConnectionStatus = (device: Device): ConnectionStatus => {
    if (!device.room_id) return "pending"

    const lastSeen = new Date(device.last_seen)
    const now = new Date()
    const diffMinutes = (now.getTime() - lastSeen.getTime()) / (1000 * 60)

    if (diffMinutes < 10) return "online"
    if (diffMinutes < 60) return "idle"
    return "offline"
  }

  const getStatusBadge = (device: Device) => {
    const status = getConnectionStatus(device)

    const configs = {
      online: { icon: SignalHigh, color: "bg-green-500", text: "En ligne" },
      pending: { icon: Clock, color: "bg-yellow-500", text: "En attente" },
      idle: { icon: SignalLow, color: "bg-orange-500", text: "Inactif" },
      offline: { icon: Signal, color: "bg-red-500", text: "Hors ligne" },
    }

    const config = configs[status]
    const Icon = config.icon

    return (
      <Badge variant="outline" className="gap-1">
        <div className={`h-2 w-2 rounded-full ${config.color}`} />
        {config.text}
      </Badge>
    )
  }

  const getDeviceName = (device: Device) => {
    if (device.device_name) return device.device_name
    const macShort = device.mac_address.slice(-6).toUpperCase()
    return `ESP32_${macShort}`
  }

  const getMacDisplay = (mac: string) => {
    if (!mac) return "N/A"
    const clean = mac.replace(/:/g, "").toUpperCase()
    return `${clean.slice(0, 4)}...${clean.slice(-4)}`
  }

  const getRelativeTime = (timestamp: string) => {
    const date = new Date(timestamp)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / (1000 * 60))
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

    if (diffMins < 1) return "À l'instant"
    if (diffMins < 60) return `Il y a ${diffMins} min`
    if (diffHours < 24) return `Il y a ${diffHours} heure${diffHours > 1 ? "s" : ""}`
    return `Il y a ${diffDays} jour${diffDays > 1 ? "s" : ""}`
  }

  const handleAssignRoom = (device: Device) => {
    setSelectedDevice(device)
    setShowAssignModal(true)
  }

  const handleEditDevice = (device: Device) => {
    setEditDevice(device)
    setShowEditModal(true)
  }

  const handleRemoveAssignment = async (device: Device) => {
    if (!confirm("Supprimer l'assignation de la salle pour cet appareil ?")) return

    const supabase = createClient()
    const { error } = await supabase.from("devices").update({ room_id: null, device_name: null }).eq("id", device.id)

    if (error) {
      toast({
        title: "Erreur",
        description: "Échec de la suppression de l'assignation",
        variant: "destructive",
      })
    } else {
      toast({
        title: "Succès",
        description: "Assignation de l'appareil supprimée",
      })
      fetchDevices()
    }
  }

  const handleLogout = () => {
    localStorage.removeItem("adminSession")
    window.location.href = "/admin/login"
  }

  const stats = {
    online: devices.filter((d) => getConnectionStatus(d) === "online").length,
    pending: devices.filter((d) => getConnectionStatus(d) === "pending").length,
    offline: devices.filter((d) => getConnectionStatus(d) === "offline").length,
  }

  if (!admin) return null

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Navigation */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center">
                <Building2 className="h-5 w-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900">Gestion des salles IoT</h1>
                <p className="text-xs text-slate-500">Administration des appareils</p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-sm font-medium text-slate-900">{admin.full_name}</p>
                <p className="text-xs text-slate-500">{admin.email}</p>
              </div>
              <Button variant="outline" size="sm" onClick={handleLogout}>
                <LogOut className="h-4 w-4 mr-2" />
                Déconnexion
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-500">Appareils totaux</p>
                <p className="text-2xl font-bold">{devices.length}</p>
              </div>
              <Waves className="h-8 w-8 text-slate-400" />
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-500">En ligne</p>
                <p className="text-2xl font-bold text-green-600">{stats.online}</p>
              </div>
              <SignalHigh className="h-8 w-8 text-green-500" />
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-500">En attente</p>
                <p className="text-2xl font-bold text-yellow-600">{stats.pending}</p>
              </div>
              <Clock className="h-8 w-8 text-yellow-500" />
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-500">Hors ligne</p>
                <p className="text-2xl font-bold text-red-600">{stats.offline}</p>
              </div>
              <Signal className="h-8 w-8 text-red-500" />
            </div>
          </Card>
        </div>

        {/* Actions Bar */}
        <Card className="p-4 mb-6">
          <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
            <div className="flex-1 w-full md:w-auto">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Rechercher des appareils..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-md text-sm"
              >
                <option value="all">Tous les appareils</option>
                <option value="online">En ligne seulement</option>
                <option value="offline">Hors ligne seulement</option>
                <option value="pending">Configuration en attente</option>
              </select>
              <Button variant="outline" size="sm" onClick={fetchDevices}>
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>

        {/* Devices Table */}
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Nom de l'appareil
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Adresse MAC
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Salle
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Statut
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Dernière connexion
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-200">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                      Chargement des appareils...
                    </td>
                  </tr>
                ) : filteredDevices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12">
                      <div className="text-center">
                        <Waves className="mx-auto h-12 w-12 text-slate-300 mb-3" />
                        <h3 className="text-lg font-medium text-slate-900 mb-1">Aucun appareil détecté</h3>
                        <p className="text-sm text-slate-500 mb-2">
                          En attente de la connexion et de l'enregistrement des appareils ESP32...
                        </p>
                        <p className="text-xs text-slate-400">
                          Les nouveaux appareils apparaîtront ici automatiquement lorsqu'ils se connectent.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredDevices.map((device) => (
                    <tr key={device.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{getDeviceName(device)}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <code className="text-sm font-mono text-slate-600" title={device.mac_address}>
                          {getMacDisplay(device.mac_address)}
                        </code>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {device.room_name ? (
                          <div>
                            <div className="font-medium text-slate-900">{device.room_name}</div>
                            {device.floor && (
                              <div className="text-xs text-slate-500">
                                Étage {device.floor}, {device.building}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Non assigné</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">{getStatusBadge(device)}</td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-slate-600" title={new Date(device.last_seen).toLocaleString()}>
                          {getRelativeTime(device.last_seen)}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {!device.room_id ? (
                            <Button size="sm" variant="outline" onClick={() => handleAssignRoom(device)}>
                              <Plus className="h-3 w-3 mr-1" />
                              Assigner une salle
                            </Button>
                          ) : (
                            <>
                              <Button size="sm" variant="outline" onClick={() => handleEditDevice(device)}>
                                <Edit className="h-3 w-3" />
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => handleRemoveAssignment(device)}>
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </main>

      {/* Modals */}
      {showAssignModal && selectedDevice && (
        <AssignRoomModal
          device={selectedDevice}
          open={showAssignModal}
          onClose={() => {
            setShowAssignModal(false)
            setSelectedDevice(null)
          }}
          onSuccess={() => {
            fetchDevices()
            setShowAssignModal(false)
            setSelectedDevice(null)
          }}
        />
      )}

      {showEditModal && editDevice && (
        <EditDeviceModal
          device={editDevice}
          open={showEditModal}
          onClose={() => {
            setShowEditModal(false)
            setEditDevice(null)
          }}
          onSuccess={() => {
            fetchDevices()
            setShowEditModal(false)
            setEditDevice(null)
          }}
        />
      )}
    </div>
  )
}
