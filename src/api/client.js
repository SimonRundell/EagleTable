/**
 * Single configured Axios instance for all calls to the PHP API. No other
 * module should call axios directly or construct its own instance.
 *
 * The base URL comes from VITE_API_BASE (see .env.example): typically
 * http://localhost/api under Laragon in development, and /api in
 * production. The auth token is read from localStorage and attached to
 * every request as a Bearer token once the player logs in.
 */
import axios from 'axios'

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE,
  timeout: 15000,
})

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('eagleTableToken')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export default apiClient
