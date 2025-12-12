"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Alert as AlertComponent, AlertDescription } from "@/components/ui/alert"
import {
  AlertTriangle,
  Droplets,
  Thermometer,
  Wind,
  X,
  Bell,
  Calendar,
  Search,
  Settings,
  Menu,
  Volume2,
  Lightbulb,
  CheckCircle2,
} from "lucide-react"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts"
import { createBrowserClient } from "@/lib/supabase"
import { BookingModal } from "@/components/booking-modal"
import { LayoutDashboard, FileText, Wrench, Users, TrendingUp } from "lucide-react"

type SensorReading = {
  id: string
  room_id: string
  device_id: string
  co2: number
  temperature: number
  humidity: number
  sound_level: number | null
  light_level: number | null
  timestamp: string
  is_occupied: boolean
}

type Room = {
  id: string
  name: string
  building: string
  floor: number
}

type Booking = {
  id: string
  room_id: string
  user_name: string
  user_email: string | null
  start_time: string
  end_time: string
  purpose: string | null
  status: string
  confirmed_at: string | null
}

type GeneratedAlert = {
  id: string
  room_id: string
  room_name: string
  type: "co2" | "temperature" | "humidity"
  message: string
  value: number
  threshold: number
  timestamp: string
  acknowledged: boolean
}

export default function Dashboard() {
  const [rooms, setRooms] = useState<Room[]>([])
  const [sensorReadings, setSensorReadings] = useState<Record<string, SensorReading>>({})
  const [activeBookings, setActiveBookings] = useState<Record<string, Booking>>({})
  const [chartData, setChartData] = useState<
    Array<{ time: string; co2: number; temperature: number; humidity: number }>
  >([])
  const [loading, setLoading] = useState(true)

  const [showAlert, setShowAlert] = useState(true)
  const [co2Enabled, setCo2Enabled] = useState(true)
  const [tempEnabled, setTempEnabled] = useState(true)
  const [humidityEnabled, setHumidityEnabled] = useState(true)
  const [bookingModalOpen, setBookingModalOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const [generatedAlerts, setGeneratedAlerts] = useState<GeneratedAlert[]>([])

  const fetchData = async () => {
    try {
      console.log("[v0] Fetching data from Supabase...")

      // Fetch rooms
      const { data: roomsData, error: roomsError } = await createBrowserClient().from("rooms").select("*").order("name")

      if (roomsError) {
        console.error("[v0] Error fetching rooms:", roomsError)
        throw roomsError
      }

      if (!roomsData) {
        setLoading(false)
        return
      }

      console.log("[v0] Rooms fetched:", roomsData)

      // Fetch rooms with their sensor data using the new structure
      const roomsWithSensorData = await Promise.all(
        roomsData.map(async (room) => {
          // Get devices assigned to this room
          const { data: devices, error: devicesError } = await createBrowserClient()
            .from("devices")
            .select("id")
            .eq("room_id", room.id)
            .eq("status", "active")

          if (devicesError) {
            console.error("[v0] Error fetching devices for room:", room.name, devicesError)
            return { room, sensorData: null }
          }

          if (!devices || devices.length === 0) {
            console.log("[v0] No devices found for room:", room.name)
            return { room, sensorData: null }
          }

          // Get latest sensor data from any device in this room
          const deviceIds = devices.map((d) => d.id)
          console.log("[v0] Device IDs for room", room.name, ":", deviceIds)

          const { data: sensorData, error: sensorError } = await createBrowserClient()
            .from("sensor_data")
            .select("*")
            .in("device_id", deviceIds)
            .order("timestamp", { ascending: false })
            .limit(1)
            .maybeSingle()

          if (sensorError) {
            console.error("[v0] Error fetching sensor data for room:", room.name, sensorError)
            return { room, sensorData: null }
          }

          console.log("[v0] Sensor data for room", room.name, ":", sensorData)
          return { room, sensorData }
        }),
      )

      // Set rooms
      setRooms(roomsData)

      // Build sensor readings map
      const latestReadings: Record<string, SensorReading> = {}

      roomsWithSensorData.forEach(({ room, sensorData }) => {
        if (sensorData) {
          latestReadings[room.id] = sensorData
        }
      })

      console.log("[v0] Latest readings per room:", latestReadings)
      setSensorReadings(latestReadings)

      const { data: chartReadings, error: chartError } = await createBrowserClient()
        .from("sensor_data")
        .select("*")
        .order("timestamp", { ascending: false })
        .limit(50)

      if (chartError) {
        console.error("[v0] Error fetching chart data:", chartError)
      } else if (chartReadings && chartReadings.length > 0) {
        // Sort by timestamp ascending for chart display
        const sortedData = chartReadings.reverse()

        const formattedChartData = sortedData.map((reading) => ({
          time: new Date(reading.timestamp).toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
          }),
          co2: reading.co2 || 0,
          temperature: reading.temperature || 0,
          humidity: reading.humidity || 0,
        }))

        console.log("[v0] Chart data prepared:", formattedChartData.length, "points")
        setChartData(formattedChartData)
      } else {
        console.log("[v0] No sensor data available for chart")
        setChartData([])
      }

      // Fetch active bookings
      const now = new Date().toISOString()
      const { data: bookingsData, error: bookingsError } = await createBrowserClient()
        .from("bookings")
        .select("*")
        .eq("status", "confirmed")
        .lte("start_time", now)
        .gte("end_time", now)

      console.log("[v0] Booking query params:", { now, status: "confirmed" })

      if (bookingsError) {
        console.error("[v0] Error fetching bookings:", bookingsError)
      } else if (bookingsData) {
        console.log("[v0] Active bookings fetched:", bookingsData)
        const bookingsByRoom: Record<string, Booking> = {}
        bookingsData.forEach((booking) => {
          bookingsByRoom[booking.room_id] = booking
        })
        setActiveBookings(bookingsByRoom)
      }

      const alerts: GeneratedAlert[] = []

      roomsWithSensorData.forEach(({ room, sensorData }) => {
        if (sensorData) {
          // CO2 alert (> 1000 ppm is high)
          if (sensorData.co2 > 1000) {
            alerts.push({
              id: `co2-${room.id}`,
              room_id: room.id,
              room_name: room.name,
              type: "co2",
              message: `Niveau CO2 élevé dans ${room.name}`,
              value: sensorData.co2,
              threshold: 1000,
              timestamp: sensorData.timestamp,
              acknowledged: false,
            })
          }

          // Temperature alert (> 26°C is high)
          if (sensorData.temperature > 26) {
            alerts.push({
              id: `temp-${room.id}`,
              room_id: room.id,
              room_name: room.name,
              type: "temperature",
              message: `Température élevée dans ${room.name}`,
              value: sensorData.temperature,
              threshold: 26,
              timestamp: sensorData.timestamp,
              acknowledged: false,
            })
          }

          // Humidity alert (> 70% is high)
          if (sensorData.humidity > 70) {
            alerts.push({
              id: `humid-${room.id}`,
              room_id: room.id,
              room_name: room.name,
              type: "humidity",
              message: `Humidité élevée dans ${room.name}`,
              value: sensorData.humidity,
              threshold: 70,
              timestamp: sensorData.timestamp,
              acknowledged: false,
            })
          }
        }
      })

      console.log("[v0] Generated alerts:", alerts)
      setGeneratedAlerts(alerts)
    } catch (error) {
      console.error("[v0] Error fetching data:", error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()

    const interval = setInterval(fetchData, 10000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const runAutoCancelCheck = async () => {
      const supabase = createBrowserClient()
      const { error } = await supabase.rpc("auto_cancel_unconfirmed_bookings")

      if (!error) {
        // Refresh data after auto-cancel
        fetchData()
      }
    }

    // Run immediately on mount
    runAutoCancelCheck()

    // Run every minute
    const interval = setInterval(runAutoCancelCheck, 60000)

    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const supabase = createBrowserClient()

    // Subscribe to booking changes
    const bookingChannel = supabase
      .channel("bookings-changes")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "bookings",
        },
        () => {
          console.log("[v0] Booking changed, refreshing...")
          fetchData()
        },
      )
      .subscribe()

    // Subscribe to sensor data changes
    const sensorChannel = supabase
      .channel("sensor-changes")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "sensor_data",
        },
        (payload) => {
          console.log("[v0] New sensor data received")
          fetchData()
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(bookingChannel)
      supabase.removeChannel(sensorChannel)
    }
  }, [])

  const averageMetrics = Object.values(sensorReadings).reduce(
    (acc, reading) => {
      acc.co2 += reading.co2
      acc.temperature += reading.temperature
      acc.humidity += reading.humidity
      acc.count += 1
      return acc
    },
    { co2: 0, temperature: 0, humidity: 0, count: 0 },
  )

  const avgCo2 = averageMetrics.count > 0 ? averageMetrics.co2 / averageMetrics.count : 0
  const avgTemp = averageMetrics.count > 0 ? averageMetrics.temperature / averageMetrics.count : 0
  const avgHumidity = averageMetrics.count > 0 ? averageMetrics.humidity / averageMetrics.count : 0

  const getRoomStatus = (roomId: string) => {
    const reading = sensorReadings[roomId]
    const booking = activeBookings[roomId]

    // Check if sensor data is recent (within last 5 minutes)
    const sensorAge = reading ? (new Date().getTime() - new Date(reading.timestamp).getTime()) / 1000 / 60 : 999

    // CASE 1: Active booking exists
    if (booking) {
      // Check if booking is confirmed (CO2 was detected)
      if (booking.confirmed_at) {
        return {
          status: "occupied",
          color: "orange",
          quality: "Occupied",
          bookedBy: booking.user_name,
          booking: booking,
          isConfirmed: true,
        }
      } else {
        // Booking exists but not yet confirmed - show countdown
        const minutesSinceStart = (new Date().getTime() - new Date(booking.start_time).getTime()) / 1000 / 60
        const minutesRemaining = Math.max(0, 10 - Math.floor(minutesSinceStart))

        return {
          status: "reserved",
          color: "blue",
          quality: "Reserved",
          bookedBy: booking.user_name,
          booking: booking,
          isConfirmed: false,
          countdown: minutesRemaining,
        }
      }
    }

    // CASE 2: No booking, check sensor
    if (!reading || sensorAge > 5) {
      return {
        status: "offline",
        color: "gray",
        quality: "Offline",
      }
    }

    // CASE 3: Sensor shows occupancy based on is_occupied field ONLY
    if (reading.is_occupied === true) {
      return {
        status: "occupied",
        color: "orange",
        quality: "Occupied",
      }
    }

    // CASE 4: Available
    return {
      status: "available",
      color: "green",
      quality: "Available",
    }
  }

  const getSoundStatus = (soundLevel: number | null | undefined) => {
    if (!soundLevel || soundLevel <= 30) {
      return { color: "text-gray-300", active: false, label: "Quiet", animate: false }
    } else if (soundLevel <= 60) {
      return { color: "text-yellow-500", active: true, label: "Moderate", animate: true }
    } else {
      return { color: "text-red-500", active: true, label: "Noisy", animate: true }
    }
  }

  const getLightStatus = (lightLevel: number | null | undefined) => {
    if (!lightLevel || lightLevel <= 30) {
      return { color: "text-gray-300", active: false, label: "Dark", filled: false }
    } else if (lightLevel <= 70) {
      return { color: "text-yellow-400", active: true, label: "Dim", filled: true }
    } else {
      return { color: "text-yellow-500", active: true, label: "Bright", filled: true }
    }
  }

  const getAlertIcon = (type: string) => {
    switch (type) {
      case "co2":
        return <Wind className="h-4 w-4 text-yellow-600" />
      case "temperature":
        return <Thermometer className="h-4 w-4 text-orange-600" />
      case "humidity":
        return <Droplets className="h-4 w-4 text-blue-600" />
      default:
        return <AlertTriangle className="h-4 w-4 text-yellow-600" />
    }
  }

  const getAlertColor = (type: string) => {
    switch (type) {
      case "co2":
        return "bg-yellow-50 border-yellow-200"
      case "temperature":
        return "bg-orange-50 border-orange-200"
      case "humidity":
        return "bg-blue-50 border-blue-200"
      default:
        return "bg-yellow-50 border-yellow-200"
    }
  }

  const acknowledgeAlert = (alertId: string) => {
    setGeneratedAlerts((prev) => prev.filter((a) => a.id !== alertId))
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-600">Chargement des données des capteurs...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      <aside
        className={`
        fixed lg:static inset-y-0 left-0 z-50
        w-[75px] bg-[#1a1a1a] flex flex-col items-center py-6 gap-8
        transition-transform duration-300
        ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
      `}
      >
        <div className="w-10 h-10 bg-gray-700 rounded-lg flex items-center justify-center">
          <LayoutDashboard className="w-5 h-5 text-white" />
        </div>
        <div className="flex flex-col gap-6">
          <button className="w-10 h-10 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-800 transition-colors">
            <LayoutDashboard className="w-5 h-5" />
          </button>
          <button className="w-10 h-10 rounded-lg flex items-center justify-center text-yellow-500 hover:bg-gray-800 transition-colors">
            <AlertTriangle className="w-5 h-5" />
          </button>
          <button className="w-10 h-10 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-800 transition-colors">
            <FileText className="w-5 h-5" />
          </button>
          <button className="w-10 h-10 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-800 transition-colors">
            <Wrench className="w-5 h-5" />
          </button>
          <button className="w-10 h-10 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-800 transition-colors">
            <Users className="w-5 h-5" />
          </button>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col">
        <header className="border-b border-gray-800 px-4 lg:px-8 py-3 lg:py-4 bg-popover-foreground">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 lg:gap-3">
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden hover:bg-gray-800"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              >
                {mobileMenuOpen ? <X className="w-5 h-5 text-gray-300" /> : <Menu className="w-5 h-5 text-gray-300" />}
              </Button>
              <img
                src="/images/green-20blue-20bold-20modern-20creative-20studio-20logo-20-281-29.png"
                alt="Campus Logo"
                className="h-10 lg:h-16 w-auto"
              />
            </div>
            <div className="flex items-center gap-2 lg:gap-4">
              <div className="relative hidden sm:block">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  placeholder="Rechercher..."
                  className="pl-10 w-[150px] sm:w-[200px] lg:w-[300px] bg-gray-800 border-gray-700 text-white placeholder:text-gray-400"
                />
              </div>
              <Button variant="ghost" size="icon" className="hover:bg-gray-800 shrink-0">
                <Bell className="w-5 h-5 text-gray-300" />
              </Button>
              <Button
                onClick={() => (window.location.href = "/admin/login")}
                className="bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-600 hover:to-blue-600 text-white shrink-0 w-full sm:w-auto"
              >
                <Settings className="w-4 h-4 mr-2" />
                <span className="hidden lg:inline">Connexion Admin</span>
              </Button>
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-auto p-4 md:p-8">
          <div className="mb-6 lg:mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-2xl lg:text-3xl font-bold text-gray-900 mb-1 lg:mb-2">Digital Campus IoT</h2>
              <p className="text-sm lg:text-base text-gray-600">
                Système de surveillance en temps réel des salles de classe intelligentes
              </p>
            </div>
            <Button
              onClick={() => setBookingModalOpen(true)}
              className="bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-600 hover:to-blue-600 text-white shrink-0 w-full sm:w-auto"
            >
              <Calendar className="w-4 h-4 mr-2" />
              Réserver une salle
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-8 mt-6 md:mt-8">
            {/* CO2 Level Card */}
            <Card className="bg-gradient-to-br from-blue-50 to-purple-50 border-none">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-medium text-gray-700">Niveau CO2</CardTitle>
                  <Wind className="w-5 h-5 text-gray-400" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-3xl lg:text-4xl font-bold text-gray-900">{avgCo2.toFixed(1)}</span>
                  <span className="text-base lg:text-lg text-gray-600">ppm</span>
                </div>
                <div className="flex items-center gap-1 text-red-600 text-sm">
                  <TrendingUp className="w-4 h-4" />
                  <span>Augmentation de 5.2%</span>
                </div>
              </CardContent>
            </Card>

            {/* Temperature Card */}
            <Card className="bg-gradient-to-br from-purple-50 to-pink-50 border-none">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-medium text-gray-700">Température</CardTitle>
                  <Thermometer className="w-5 h-5 text-gray-400" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-3xl lg:text-4xl font-bold text-gray-900">{avgTemp.toFixed(1)}</span>
                  <span className="text-base lg:text-lg text-gray-600">°C</span>
                </div>
                <div className="flex items-center gap-1 text-red-600 text-sm">
                  <TrendingUp className="w-4 h-4" />
                  <span>Augmentation de 1.8%</span>
                </div>
              </CardContent>
            </Card>

            {/* Humidity Card */}
            <Card className="bg-gradient-to-br from-green-50 to-emerald-50 border-none sm:col-span-2 lg:col-span-1">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-medium text-gray-700">Humidité</CardTitle>
                  <Droplets className="w-5 h-5 text-blue-400" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-3xl lg:text-4xl font-bold text-gray-900">{avgHumidity.toFixed(1)}</span>
                  <span className="text-base lg:text-lg text-gray-600">%</span>
                </div>
                <div className="flex items-center gap-1 text-red-600 text-sm">
                  <TrendingUp className="w-4 h-4" />
                  <span>Augmentation de 3.5%</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-8 mt-6 md:mt-8">
            {/* Your Assets Section */}
            <div className="lg:col-span-2 space-y-6">
              <h3 className="text-lg lg:text-xl font-bold text-gray-900">Vos actifs</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {rooms.map((room) => {
                  const reading = sensorReadings[room.id]
                  const status = getRoomStatus(room.id)
                  const booking = activeBookings[room.id]

                  return (
                    <Card
                      key={room.id}
                      className={`backdrop-blur-xl border border-white/10 shadow-2xl hover:shadow-xl transition-all duration-300 ${
                        status.status === "occupied"
                          ? "border-orange-200/40"
                          : status.status === "reserved"
                            ? "border-blue-200/40"
                            : status.status === "offline"
                              ? "border-gray-200/40"
                              : "border-green-200/40"
                      }`}
                    >
                      <CardHeader className="pb-3">
                        <div className="flex items-center justify-between mb-2">
                          <CardTitle className="text-base font-semibold">{room.name}</CardTitle>
                          <div className="flex items-center gap-2">
                            {reading && (
                              <>
                                {/* Sound Indicator */}
                                <Volume2
                                  className={`w-4 h-4 ${getSoundStatus(reading.sound_level).color} ${
                                    getSoundStatus(reading.sound_level).active ? "" : "opacity-30"
                                  } ${getSoundStatus(reading.sound_level).animate ? "animate-pulse" : ""}`}
                                  title={`Sound: ${reading.sound_level || 0}/100 - ${getSoundStatus(reading.sound_level).label}`}
                                />

                                {/* Light Indicator */}
                                <Lightbulb
                                  className={`w-4 h-4 ${getLightStatus(reading.light_level).color} ${
                                    getLightStatus(reading.light_level).active ? "" : "opacity-30"
                                  }`}
                                  fill={getLightStatus(reading.light_level).filled ? "currentColor" : "none"}
                                  title={`Light: ${reading.light_level || 0}/100 - ${getLightStatus(reading.light_level).label}`}
                                />
                              </>
                            )}
                          </div>
                          {status.status === "reserved" && (
                            <Badge variant="secondary" className="bg-blue-500 text-white hover:bg-blue-500">
                              Réservée
                            </Badge>
                          )}
                          {status.status === "occupied" && booking && (
                            <Badge variant="secondary" className="bg-orange-500 text-white hover:bg-orange-500">
                              Occupée
                            </Badge>
                          )}
                          {status.status === "available" && (
                            <Badge variant="secondary" className="bg-green-500 text-white hover:bg-green-500">
                              Disponible
                            </Badge>
                          )}
                          {status.status === "offline" && (
                            <Badge variant="secondary" className="bg-gray-500 text-white hover:bg-gray-500">
                              Hors ligne
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <div className={`w-2 h-2 rounded-full bg-${status.color}-500`} />
                          <span className="text-sm text-gray-600 capitalize">{status.status}</span>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {booking && (
                          <div className="mb-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
                            <p className="text-sm font-semibold text-blue-900 flex items-center gap-2">
                              <span>👤</span>
                              {booking.user_name}
                            </p>
                            <p className="text-xs text-blue-700 mt-1 flex items-center gap-2">
                              <span>🕐</span>
                              {new Date(booking.start_time).toLocaleTimeString("fr-FR", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}{" "}
                              -{" "}
                              {new Date(booking.end_time).toLocaleTimeString("fr-FR", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </p>
                            {booking.purpose && (
                              <p className="text-xs text-gray-600 mt-1 flex items-center gap-2">
                                <span>📝</span>
                                {booking.purpose}
                              </p>
                            )}

                            {!status.isConfirmed && status.countdown !== undefined && (
                              <div className="mt-2 flex items-center gap-2 text-orange-600 animate-pulse">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                                  />
                                </svg>
                                <span className="text-xs font-semibold">
                                  Confirmation needed in {status.countdown} min
                                </span>
                              </div>
                            )}

                            {status.isConfirmed && (
                              <div className="mt-2 flex items-center gap-2 text-green-600">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                                  />
                                </svg>
                                <span className="text-xs font-semibold">Confirmed</span>
                              </div>
                            )}
                          </div>
                        )}

                        {reading ? (
                          <>
                            <div className="flex justify-between items-center">
                              <span className="text-sm text-gray-600">CO2</span>
                              <span className="font-semibold text-gray-900">{reading.co2.toFixed(0)} ppm</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-sm text-gray-600">Température</span>
                              <span className="font-semibold text-gray-900">{reading.temperature.toFixed(1)}°C</span>
                            </div>
                            <div className="mt-3 pt-3 border-t border-gray-200">
                              <span className="text-sm text-gray-900">
                                Qualité de l'air:{" "}
                                <span className={`font-semibold text-${status.color}-600`}>{status.quality}</span>
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="flex items-center justify-center py-8">
                            <span className="text-sm text-gray-500">Aucun capteur</span>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            </div>

            {/* Alerts Panel */}
            <div className="lg:col-span-1">
              <h3 className="text-lg lg:text-xl font-bold text-gray-900 mb-4">Alertes</h3>

              <div className="space-y-3">
                {generatedAlerts.length === 0 ? (
                  <Card className="backdrop-blur-xl border border-white/10 shadow-2xl bg-white/20">
                    <CardContent className="p-6 text-center">
                      <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto mb-2" />
                      <p className="text-sm text-gray-600">Aucune alerte active</p>
                    </CardContent>
                  </Card>
                ) : (
                  generatedAlerts.map((alert) => (
                    <AlertComponent key={alert.id} className={getAlertColor(alert.type)}>
                      {getAlertIcon(alert.type)}
                      <AlertDescription className="flex items-start justify-between gap-2">
                        <div className="flex-1">
                          <p className="font-medium text-gray-900">{alert.message}</p>
                          <p className="text-sm text-gray-600 mt-1">
                            {alert.type === "co2" && `${alert.value.toFixed(0)} ppm (seuil: ${alert.threshold} ppm)`}
                            {alert.type === "temperature" &&
                              `${alert.value.toFixed(1)}°C (seuil: ${alert.threshold}°C)`}
                            {alert.type === "humidity" && `${alert.value.toFixed(1)}% (seuil: ${alert.threshold}%)`}
                          </p>
                          <p className="text-xs text-gray-500 mt-1">
                            {new Date(alert.timestamp).toLocaleTimeString("fr-FR")}
                          </p>
                        </div>
                        <div className="flex gap-1 flex-shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-xs h-8 bg-white/50"
                            onClick={() => acknowledgeAlert(alert.id)}
                          >
                            OK
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 w-8 p-0"
                            onClick={() => acknowledgeAlert(alert.id)}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      </AlertDescription>
                    </AlertComponent>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 lg:col-span-3">
            <Card className="backdrop-blur-xl bg-white/20 border-white/10">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-lg lg:text-xl font-bold text-gray-900">Surveillance en temps réel</CardTitle>
                <div className="flex gap-2 lg:gap-4 flex-wrap">
                  <label className="flex items-center gap-1.5 lg:gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={co2Enabled}
                      onChange={(e) => setCo2Enabled(e.target.checked)}
                      className="w-3 h-3 lg:w-4 lg:h-4 accent-cyan-600"
                    />
                    <span className="text-xs lg:text-sm font-medium text-gray-700">CO2</span>
                  </label>
                  <label className="flex items-center gap-1.5 lg:gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tempEnabled}
                      onChange={(e) => setTempEnabled(e.target.checked)}
                      className="w-3 h-3 lg:w-4 lg:h-4 accent-orange-600"
                    />
                    <span className="text-xs lg:text-sm font-medium text-gray-700">Température</span>
                  </label>
                  <label className="flex items-center gap-1.5 lg:gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={humidityEnabled}
                      onChange={(e) => setHumidityEnabled(e.target.checked)}
                      className="w-3 h-3 lg:w-4 lg:h-4 accent-green-600"
                    />
                    <span className="text-xs lg:text-sm font-medium text-gray-700">Humidité</span>
                  </label>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-[250px] sm:h-[300px] lg:h-[400px]">
                  {chartData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                        <XAxis dataKey="time" tick={{ fontSize: 12 }} stroke="#999" />
                        <YAxis
                          yAxisId="left"
                          tick={{ fontSize: 12 }}
                          stroke="#06b6d4"
                          domain={[0, "auto"]}
                          label={{ value: "CO2 (ppm)", angle: -90, position: "insideLeft", style: { fontSize: 12 } }}
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          tick={{ fontSize: 12 }}
                          stroke="#f97316"
                          domain={[0, 100]}
                          label={{
                            value: "Temp (°C) / Humidité (%)",
                            angle: 90,
                            position: "insideRight",
                            style: { fontSize: 12 },
                          }}
                        />
                        <Tooltip />
                        {co2Enabled && (
                          <Line
                            type="monotone"
                            dataKey="co2"
                            stroke="#06b6d4"
                            strokeWidth={2}
                            dot={false}
                            name="CO2 (ppm)"
                            yAxisId="left"
                          />
                        )}
                        {tempEnabled && (
                          <Line
                            type="monotone"
                            dataKey="temperature"
                            stroke="#f97316"
                            strokeWidth={2}
                            dot={false}
                            name="Température (°C)"
                            yAxisId="right"
                          />
                        )}
                        {humidityEnabled && (
                          <Line
                            type="monotone"
                            dataKey="humidity"
                            stroke="#10b981"
                            strokeWidth={2}
                            dot={false}
                            name="Humidité (%)"
                            yAxisId="right"
                          />
                        )}
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex items-center justify-center h-full text-gray-500">
                      No sensor data available
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
      </div>

      <BookingModal open={bookingModalOpen} onOpenChange={setBookingModalOpen} />
    </div>
  )
}
