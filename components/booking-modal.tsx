"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Calendar } from "@/components/ui/calendar"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent } from "@/components/ui/card"
import { createClient } from "@/lib/supabase"
import { Wind, Thermometer, ChevronRight, ChevronLeft, Check } from "lucide-react"
import { useToast } from "@/hooks/use-toast"

type Room = {
  id: string
  name: string
  building: string
  floor: number
}

type SensorReading = {
  co2: number
  temperature: number
  timestamp: string
}

type RoomWithSensor = Room & {
  sensor?: SensorReading
}

type Booking = {
  start_time: string
  end_time: string
}

export function BookingModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [currentStep, setCurrentStep] = useState(1)
  const [rooms, setRooms] = useState<RoomWithSensor[]>([])
  const [selectedRoom, setSelectedRoom] = useState<RoomWithSensor | null>(null)
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(new Date())
  const [selectedTime, setSelectedTime] = useState<string>("")
  const [duration, setDuration] = useState<number>(1)
  const [userName, setUserName] = useState("")
  const [userEmail, setUserEmail] = useState("")
  const [purpose, setPurpose] = useState("")
  const [existingBookings, setExistingBookings] = useState<Booking[]>([])
  const [floorFilter, setFloorFilter] = useState<number | "all">("all")
  const [availableOnly, setAvailableOnly] = useState(false)
  const [loading, setLoading] = useState(false)
  const { toast } = useToast()

  // Fetch rooms on mount
  useEffect(() => {
    if (open) {
      fetchRooms()
    }
  }, [open])

  // Fetch bookings when date changes
  useEffect(() => {
    if (selectedRoom && selectedDate) {
      fetchBookings()
    }
  }, [selectedRoom, selectedDate])

  const fetchRooms = async () => {
    const supabase = createClient()

    const { data: roomsData, error: roomsError } = await supabase.from("rooms").select("*").order("name")

    if (roomsError) {
      console.error("Error fetching rooms:", roomsError)
      return
    }

    // Fetch latest sensor data for each room
    const { data: sensorsData, error: sensorsError } = await supabase
      .from("sensor_data")
      .select("*")
      .order("timestamp", { ascending: false })

    if (sensorsError) {
      console.error("Error fetching sensor data:", sensorsError)
    }

    // Merge rooms with sensor data
    const roomsWithSensors =
      roomsData?.map((room) => {
        const sensor = sensorsData?.find((s) => s.room_id === room.id)
        return {
          ...room,
          sensor: sensor
            ? {
                co2: sensor.co2,
                temperature: sensor.temperature,
                timestamp: sensor.timestamp,
              }
            : undefined,
        }
      }) || []

    setRooms(roomsWithSensors)
  }

  const fetchBookings = async () => {
    if (!selectedRoom || !selectedDate) return

    const supabase = createClient()
    const dateStr = selectedDate.toISOString().split("T")[0]

    const { data, error } = await supabase
      .from("bookings")
      .select("start_time, end_time")
      .eq("room_id", selectedRoom.id)
      .eq("status", "CONFIRMED")
      .gte("start_time", `${dateStr}T00:00:00`)
      .lt("start_time", `${dateStr}T23:59:59`)

    if (error) {
      console.error("Error fetching bookings:", error)
      return
    }

    setExistingBookings(data || [])
  }

  const getRoomStatus = (room: RoomWithSensor) => {
    if (!room.sensor) return { status: "Offline", color: "gray", available: false }

    if (room.sensor.co2 < 600) {
      return { status: "Available", color: "green", available: true }
    } else {
      return { status: "Occupied", color: "yellow", available: false }
    }
  }

  const getAirQuality = (co2: number) => {
    if (co2 < 600) return "Good"
    if (co2 < 1000) return "Moderate"
    return "Poor"
  }

  const generateTimeSlots = () => {
    const slots = []
    for (let hour = 8; hour < 20; hour++) {
      for (let minute = 0; minute < 60; minute += 30) {
        const timeStr = `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`
        slots.push(timeStr)
      }
    }
    return slots
  }

  const isTimeSlotAvailable = (time: string) => {
    if (!selectedDate) return false

    const now = new Date()
    const slotDateTime = new Date(selectedDate)
    const [hours, minutes] = time.split(":")
    slotDateTime.setHours(Number.parseInt(hours), Number.parseInt(minutes), 0, 0)

    // Check if slot is in the past
    if (slotDateTime < now) return false

    // Check if slot conflicts with existing bookings
    const slotEnd = new Date(slotDateTime.getTime() + duration * 60 * 60 * 1000)

    return !existingBookings.some((booking) => {
      const bookingStart = new Date(booking.start_time)
      const bookingEnd = new Date(booking.end_time)

      return (
        (slotDateTime >= bookingStart && slotDateTime < bookingEnd) ||
        (slotEnd > bookingStart && slotEnd <= bookingEnd) ||
        (slotDateTime <= bookingStart && slotEnd >= bookingEnd)
      )
    })
  }

  const handleConfirmBooking = async () => {
    if (!selectedRoom || !selectedDate || !selectedTime || !userName.trim()) {
      toast({
        title: "Missing information",
        description: "Please fill in all required fields.",
        variant: "destructive",
      })
      return
    }

    setLoading(true)

    const supabase = createClient()
    const [hours, minutes] = selectedTime.split(":")
    const startTime = new Date(selectedDate)
    startTime.setHours(Number.parseInt(hours), Number.parseInt(minutes), 0, 0)

    const endTime = new Date(startTime.getTime() + duration * 60 * 60 * 1000)

    const { error } = await supabase.from("bookings").insert({
      room_id: selectedRoom.id,
      user_name: userName,
      user_email: userEmail || null,
      start_time: startTime.toISOString(),
      end_time: endTime.toISOString(),
      purpose: purpose || null,
      status: "CONFIRMED",
    })

    setLoading(false)

    if (error) {
      console.error("Error creating booking:", error)
      toast({
        title: "Booking failed",
        description: "Failed to create booking. Please try again.",
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Room booked successfully!",
      description: `${selectedRoom.name} has been booked for ${selectedDate.toLocaleDateString()}.`,
    })

    // Reset and close
    handleClose()
  }

  const handleClose = () => {
    setCurrentStep(1)
    setSelectedRoom(null)
    setSelectedDate(new Date())
    setSelectedTime("")
    setDuration(1)
    setUserName("")
    setUserEmail("")
    setPurpose("")
    setExistingBookings([])
    setFloorFilter("all")
    setAvailableOnly(false)
    onOpenChange(false)
  }

  const filteredRooms = rooms.filter((room) => {
    if (floorFilter !== "all" && room.floor !== floorFilter) return false
    if (availableOnly && !getRoomStatus(room).available) return false
    return true
  })

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold">Book a Room</DialogTitle>
        </DialogHeader>

        {/* Progress Bar */}
        <div className="flex items-center gap-2 mb-6">
          <div className={`flex items-center gap-2 ${currentStep >= 1 ? "text-blue-600" : "text-gray-400"}`}>
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center ${currentStep >= 1 ? "bg-blue-600 text-white" : "bg-gray-200"}`}
            >
              {currentStep > 1 ? <Check className="w-5 h-5" /> : "1"}
            </div>
            <span className="text-sm font-medium">Select Room</span>
          </div>
          <ChevronRight className="w-4 h-4 text-gray-400" />
          <div className={`flex items-center gap-2 ${currentStep >= 2 ? "text-blue-600" : "text-gray-400"}`}>
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center ${currentStep >= 2 ? "bg-blue-600 text-white" : "bg-gray-200"}`}
            >
              {currentStep > 2 ? <Check className="w-5 h-5" /> : "2"}
            </div>
            <span className="text-sm font-medium">Choose Time</span>
          </div>
          <ChevronRight className="w-4 h-4 text-gray-400" />
          <div className={`flex items-center gap-2 ${currentStep >= 3 ? "text-blue-600" : "text-gray-400"}`}>
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center ${currentStep >= 3 ? "bg-blue-600 text-white" : "bg-gray-200"}`}
            >
              3
            </div>
            <span className="text-sm font-medium">Confirm</span>
          </div>
        </div>

        {/* Step 1: Select Room */}
        {currentStep === 1 && (
          <div className="space-y-4">
            <div className="flex items-center gap-4 mb-4">
              <div className="flex gap-2">
                <Button
                  variant={floorFilter === "all" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFloorFilter("all")}
                >
                  All Floors
                </Button>
                {[1, 2, 3, 4].map((floor) => (
                  <Button
                    key={floor}
                    variant={floorFilter === floor ? "default" : "outline"}
                    size="sm"
                    onClick={() => setFloorFilter(floor)}
                  >
                    Floor {floor}
                  </Button>
                ))}
              </div>
              <label className="flex items-center gap-2 ml-auto">
                <input
                  type="checkbox"
                  checked={availableOnly}
                  onChange={(e) => setAvailableOnly(e.target.checked)}
                  className="w-4 h-4 accent-blue-600"
                />
                <span className="text-sm">Available only</span>
              </label>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-h-[400px] overflow-y-auto">
              {filteredRooms.map((room) => {
                const status = getRoomStatus(room)
                return (
                  <Card
                    key={room.id}
                    className={`cursor-pointer transition-all hover:shadow-md ${
                      selectedRoom?.id === room.id ? "ring-2 ring-blue-600" : ""
                    }`}
                    onClick={() => setSelectedRoom(room)}
                  >
                    <CardContent className="p-4">
                      <div className="mb-2">
                        <h4 className="font-semibold text-sm">{room.name}</h4>
                        <p className="text-xs text-gray-500">Floor {room.floor}</p>
                      </div>
                      <Badge
                        variant="secondary"
                        className={`mb-2 ${
                          status.color === "green"
                            ? "bg-green-100 text-green-800"
                            : status.color === "yellow"
                              ? "bg-yellow-100 text-yellow-800"
                              : "bg-gray-100 text-gray-800"
                        }`}
                      >
                        {status.status}
                      </Badge>
                      {room.sensor && (
                        <div className="space-y-1 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-gray-600">CO2</span>
                            <span className="font-medium">{room.sensor.co2.toFixed(0)} ppm</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-gray-600">Temp</span>
                            <span className="font-medium">{room.sensor.temperature.toFixed(1)}°C</span>
                          </div>
                          <div className="text-gray-600">
                            Air: <span className="font-medium">{getAirQuality(room.sensor.co2)}</span>
                          </div>
                        </div>
                      )}
                      {selectedRoom?.id === room.id && (
                        <Button size="sm" className="w-full mt-2">
                          Selected
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>

            <div className="flex justify-end">
              <Button onClick={() => setCurrentStep(2)} disabled={!selectedRoom}>
                Next
                <ChevronRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Choose Time */}
        {currentStep === 2 && selectedRoom && (
          <div className="space-y-4">
            <Card className="bg-blue-50 border-blue-200">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-semibold">{selectedRoom.name}</h4>
                    <p className="text-sm text-gray-600">Floor {selectedRoom.floor}</p>
                  </div>
                  {selectedRoom.sensor && (
                    <div className="flex gap-4 text-sm">
                      <div className="flex items-center gap-1">
                        <Wind className="w-4 h-4" />
                        <span>{selectedRoom.sensor.co2.toFixed(0)} ppm</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Thermometer className="w-4 h-4" />
                        <span>{selectedRoom.sensor.temperature.toFixed(1)}°C</span>
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <Label className="mb-2 block">Select Date</Label>
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={setSelectedDate}
                  disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
                  className="rounded-md border"
                />
              </div>

              <div className="space-y-4">
                <div>
                  <Label className="mb-2 block">Duration</Label>
                  <Select value={duration.toString()} onValueChange={(v) => setDuration(Number.parseFloat(v))}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0.5">30 minutes</SelectItem>
                      <SelectItem value="1">1 hour</SelectItem>
                      <SelectItem value="1.5">1.5 hours</SelectItem>
                      <SelectItem value="2">2 hours</SelectItem>
                      <SelectItem value="3">3 hours</SelectItem>
                      <SelectItem value="4">4 hours</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="mb-2 block">Select Time</Label>
                  <div className="grid grid-cols-4 gap-2 max-h-[300px] overflow-y-auto p-2 border rounded-md">
                    {generateTimeSlots().map((time) => {
                      const available = isTimeSlotAvailable(time)
                      return (
                        <Button
                          key={time}
                          variant={selectedTime === time ? "default" : "outline"}
                          size="sm"
                          disabled={!available}
                          onClick={() => setSelectedTime(time)}
                          className={`${
                            !available
                              ? "opacity-50 cursor-not-allowed"
                              : available
                                ? "hover:bg-green-50 hover:border-green-300"
                                : ""
                          }`}
                        >
                          {time}
                        </Button>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>

            {selectedDate && selectedTime && (
              <Card className="bg-green-50 border-green-200">
                <CardContent className="p-4">
                  <h4 className="font-semibold mb-2">Booking Summary</h4>
                  <div className="space-y-1 text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-600">Room:</span>
                      <span className="font-medium">{selectedRoom.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Date:</span>
                      <span className="font-medium">{selectedDate.toLocaleDateString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Time:</span>
                      <span className="font-medium">{selectedTime}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Duration:</span>
                      <span className="font-medium">{duration === 0.5 ? "30 min" : `${duration}h`}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setCurrentStep(1)}>
                <ChevronLeft className="w-4 h-4 mr-1" />
                Back
              </Button>
              <Button onClick={() => setCurrentStep(3)} disabled={!selectedTime}>
                Next
                <ChevronRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Confirm */}
        {currentStep === 3 && selectedRoom && selectedDate && selectedTime && (
          <div className="space-y-4">
            <Card className="bg-blue-50 border-blue-200">
              <CardContent className="p-4">
                <h4 className="font-semibold mb-3">Booking Summary</h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Room:</span>
                    <span className="font-medium">
                      {selectedRoom.name} (Floor {selectedRoom.floor})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Date:</span>
                    <span className="font-medium">{selectedDate.toLocaleDateString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Time:</span>
                    <span className="font-medium">
                      {selectedTime} - {(() => {
                        const [h, m] = selectedTime.split(":").map(Number)
                        const endHour = h + Math.floor(duration)
                        const endMin = m + (duration % 1) * 60
                        return `${endHour.toString().padStart(2, "0")}:${endMin.toString().padStart(2, "0")}`
                      })()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Duration:</span>
                    <span className="font-medium">
                      {duration === 0.5 ? "30 minutes" : `${duration} hour${duration > 1 ? "s" : ""}`}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="space-y-4">
              <div>
                <Label htmlFor="userName">Name *</Label>
                <Input
                  id="userName"
                  placeholder="Enter your name"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="userEmail">Email (optional)</Label>
                <Input
                  id="userEmail"
                  type="email"
                  placeholder="your@email.com"
                  value={userEmail}
                  onChange={(e) => setUserEmail(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="purpose">Purpose (optional)</Label>
                <Textarea
                  id="purpose"
                  placeholder="What is this booking for?"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="mt-1"
                  rows={3}
                />
              </div>
            </div>

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setCurrentStep(2)}>
                <ChevronLeft className="w-4 h-4 mr-1" />
                Back
              </Button>
              <Button onClick={handleConfirmBooking} disabled={loading || !userName.trim()}>
                {loading ? "Booking..." : "Confirm Booking"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
