import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import Toaster from './components/Toaster'
import ButtonPressFeedback from './components/ButtonPressFeedback'
import MotionEffects from './components/MotionEffects'
import { AuthProvider } from './auth/AuthContext'
import { ThemeProvider } from './components/brand/useTheme'
import './styles/fitpulse-v3.css'
import './styles/experience.css'
import './styles/controls.css'
import './styles/motion.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <App />
        <Toaster />
        <ButtonPressFeedback />
        <MotionEffects />
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>
)
