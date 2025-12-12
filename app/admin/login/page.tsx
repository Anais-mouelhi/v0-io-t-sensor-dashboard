"use client"

import type React from "react"

import { useState } from "react"
import { createClient } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Building2 } from "lucide-react"

export default function AdminLogin() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setLoading(true)

    try {
      const supabase = createClient()

      console.log("[v0] Attempting login for:", email)

      // Call the RPC function
      const { data, error: rpcError } = await supabase.rpc("verify_admin_login", {
        email_input: email,
        password_input: password,
      })

      console.log("[v0] Login response:", data, rpcError)

      if (rpcError) {
        console.error("[v0] RPC error:", rpcError)
        throw rpcError
      }

      if (data && data.length > 0) {
        // Login successful
        const admin = data[0]
        console.log("[v0] Login successful:", admin)

        // Store in localStorage
        localStorage.setItem(
          "adminSession",
          JSON.stringify({
            id: admin.id,
            email: admin.email,
            full_name: admin.full_name,
            loginTime: new Date().toISOString(),
          }),
        )

        // Redirect
        window.location.href = "/admin/dashboard"
      } else {
        console.log("[v0] No admin found")
        setError("Email ou mot de passe incorrect")
      }
    } catch (err: any) {
      console.error("[v0] Login error:", err)
      setError("Erreur de connexion: " + err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1 text-center">
          <div className="flex justify-center mb-4">
            <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center">
              <Building2 className="h-6 w-6 text-white" />
            </div>
          </div>
          <CardTitle className="text-2xl font-bold">Gestion des salles IoT</CardTitle>
          <CardDescription>Connectez-vous pour accéder au tableau de bord admin</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLogin} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="admin@campus.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe</Label>
              <Input
                id="password"
                type="password"
                placeholder="Entrez votre mot de passe"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Connexion..." : "Se connecter"}
            </Button>

            <p className="text-sm text-center text-muted-foreground">Identifiants démo: admin@campus.com / admin123</p>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
