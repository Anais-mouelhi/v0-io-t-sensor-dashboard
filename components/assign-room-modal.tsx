"use client"

import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { useToast } from "@/hooks/use-toast"

interface Room {
  id: string
  name: string
  building: string
  floor: number
}

interface Device {
  id: string
  mac_address: string
  device_name: string | null
}

interface AssignRoomModalProps {
  device: Device
  open: boolean
  onClose: () => void
  onSuccess: () => void
}

export function AssignRoomModal({ device, open, onClose, onSuccess }: AssignRoomModalProps) {
  const [rooms, setRooms] = useState<Room[]>([])
  const [selectedRoomId, setSelectedRoomId] = useState<string>("")
  const [deviceName, setDeviceName] = useState("")
  const [searchQuery, setSearchQuery] = useState("")
  const [loading, setLoading] = useState(false)
  const { toast } = useToast()

  useEffect(() => {
    if (open) {
      fetchRooms()
    }
  }, [open])

  const fetchRooms = async () => {
    const supabase = createClient()
    const { data, error } = await supabase.from("rooms").select("id, name, floor, building").order("name")

    if (!error && data) {
      setRooms(data)
    }
  }

  const handleAssign = async () => {
    if (!selectedRoomId) {
      toast({
        title: "Error",
        description: "Please select a room",
        variant: "destructive",
      })
      return
    }

    setLoading(true)
    const supabase = createClient()

    const selectedRoom = rooms.find((r) => r.id === selectedRoomId)
    const finalDeviceName = deviceName || `Capteur ${selectedRoom?.name}`

    const { error } = await supabase
      .from("devices")
      .update({
        room_id: selectedRoomId,
        device_name: finalDeviceName,
      })
      .eq("id", device.id)

    setLoading(false)

    if (error) {
      toast({
        title: "Error",
        description: "Failed to assign room",
        variant: "destructive",
      })
    } else {
      toast({
        title: "Success",
        description: `Device assigned to ${selectedRoom?.name}`,
      })
      onSuccess()
    }
  }

  const filteredRooms = rooms.filter(
    (room) =>
      room.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      room.building.toLowerCase().includes(searchQuery.toLowerCase()),
  )

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Assign Device to Room</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="bg-slate-50 p-3 rounded-lg">
            <p className="text-sm font-medium">Device: ESP32_{device.mac_address?.slice(-6) || "N/A"}</p>
            <p className="text-xs text-slate-500 font-mono">{device.mac_address || "N/A"}</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="search">Select Room *</Label>
            <Input
              id="search"
              placeholder="Search rooms..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto border rounded-lg p-3">
            <p className="text-sm font-medium mb-2">Available rooms:</p>
            <RadioGroup value={selectedRoomId} onValueChange={setSelectedRoomId}>
              {filteredRooms.map((room) => (
                <div key={room.id} className="flex items-center space-x-2">
                  <RadioGroupItem value={room.id} id={room.id} />
                  <Label htmlFor={room.id} className="cursor-pointer flex-1">
                    {room.name}{" "}
                    <span className="text-xs text-slate-500">
                      (Floor {room.floor}, {room.building})
                    </span>
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>

          <div className="space-y-2">
            <Label htmlFor="deviceName">Device Name (optional)</Label>
            <Input
              id="deviceName"
              placeholder="Capteur Room 4.2"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
            />
          </div>

          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleAssign} disabled={loading}>
              {loading ? "Assigning..." : "Assign Room"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
