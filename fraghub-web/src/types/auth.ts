export interface User {
  id: string
  email: string
  name: string
  role: string
  steamId?: string | null
  avatarUrl?: string | null
}

export interface AuthResponse {
  accessToken: string
  user: User
}

export interface ApiError {
  error: string
  statusCode: number
  /** Códigos de domínio opcionais devolvidos pela API (ex.: STEAM_REQUIRED). */
  code?: string
}
