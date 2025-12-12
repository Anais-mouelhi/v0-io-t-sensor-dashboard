"use client"

import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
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
  room_id: string | null
  status: string
}

interface EditDeviceModalProps {
  device: Device
  open: boolean
  onClose: () => void
  onSuccess: () => void
}

export function EditDeviceModal({ device, open, onClose, onSuccess }: EditDeviceModalProps) {
  const [rooms, setRooms] = useState<Room[]>([])
  const [deviceName, setDeviceName] = useState(device.device_name || "")
  const [selectedRoomId, setSelectedRoomId] = useState(device.room_id || "")
  const [status, setStatus] = useState(device.status)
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

  const handleSave = async () => {
    setLoading(true)
    const supabase = createClient()

    const { error } = await supabase
      .from("devices")
      .update({
        device_name: deviceName,
        room_id: selectedRoomId || null,
        status,
      })
      .eq("id", device.id)

    setLoading(false)

    if (error) {
      toast({
        title: "Error",
        description: "Failed to update device",
        variant: "destructive",
      })
    } else {
      toast({
        title: "Success",
        description: "Device updated successfully",
      })
      onSuccess()
    }
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Device</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Device Name</Label>
            <Input
              id="name"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="Capteur Room 4.2"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="room">Room Assignment</Label>
            <Select value={selectedRoomId} onValueChange={setSelectedRoomId}>
              <SelectTrigger>
                <SelectValue placeholder="Select a room" />
              </SelectTrigger>
              <SelectContent>
                {rooms.map((room) => (
                  <SelectItem key={room.id} value={room.id}>
                    {room.name} (Floor {room.floor})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="status">Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
                <SelectItem value="maintenance">Maintenance</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={loading}>
              {loading ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
