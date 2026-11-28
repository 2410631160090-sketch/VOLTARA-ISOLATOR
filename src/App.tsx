import { useEffect, useState, type FormEvent } from 'react'
import {
  Zap,
  LayoutDashboard,
  Map,
  ScanSearch,
  History,
  ClipboardList,
  AlertTriangle,
  Bell,
  Search,
  Menu,
  ChevronRight,
  Activity,
  Upload,
  ImagePlus,
  X,
  MapPin,
  FileImage,
  CalendarClock,
  Sun,
  Moon,
  LoaderCircle,
  CheckCircle2,
  Wifi,
  WifiOff,
  RefreshCw,
} from 'lucide-react'

const API_URL = 'http://127.0.0.1:5000'

// ========================================
// PEMETAAN KELAS TAMPILAN VOLTARA
// ========================================
const displayClassName = (className: string): string => {
  if (className === 'Retak' || className === 'Pecah') {
    return 'Isolator Rusak'
  }

  return className
}

const displayDetectedClasses = (classes: string[]): string[] => {
  return [...new Set(classes.map(displayClassName))]
}

const navigation = [
  { name: 'Dashboard', icon: LayoutDashboard },
  { name: 'Daftar Lokasi Aset Isolator', icon: Map },
  { name: 'Inspeksi Isolator', icon: ScanSearch },
  { name: 'Riwayat Inspeksi', icon: History },
  { name: 'Rekomendasi Treatment', icon: ClipboardList },
  { name: 'Prioritas Perbaikan', icon: AlertTriangle },
]

type Detection = {
  class_id: number
  class_name: string
  confidence: number
  confidence_percent: number
  box: {
    x1: number
    y1: number
    x2: number
    y2: number
  }
}

type AnalysisResult = {
  success: boolean
  message: string
  inspection_id: number
  asset_id: string
  location: string
  inspected_at: string
  image_path: string
  total_detections: number
  detected_classes: string[]
  detections: Detection[]
  annotated_image: string
}

type InspectionRecord = {
  id: number
  asset_id: string
  location: string
  image_filename: string
  image_path: string
  total_detections: number
  detected_classes: string[]
  inspected_at: string
}

type InspectionDetail = InspectionRecord & {
  detections: {
    id: number
    class_id: number
    class_name: string
    confidence: number
    box: {
      x1: number
      y1: number
      x2: number
      y2: number
    }
  }[]
}

function App() {
  const [activePage, setActivePage] = useState('Dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(true)

  // TEMA
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('voltara-theme') !== 'light'
    } catch {
      return true
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('voltara-theme', darkMode ? 'dark' : 'light')
    } catch {
      // Tema tetap berfungsi tanpa localStorage.
    }
  }, [darkMode])

  // STATUS BACKEND
  const [backendOnline, setBackendOnline] = useState(false)

  useEffect(() => {
    let active = true

    const checkBackend = async () => {
      try {
        const response = await fetch(`${API_URL}/api/health`)
        const data = await response.json()

        if (active) {
          setBackendOnline(
            response.ok &&
            data.model_loaded === true &&
            data.database_connected === true
          )
        }
      } catch {
        if (active) setBackendOnline(false)
      }
    }

    checkBackend()
    const interval = window.setInterval(checkBackend, 10000)

    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [])

  // FORM INSPEKSI
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [assetId, setAssetId] = useState('')
  const [location, setLocation] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [analysisResult, setAnalysisResult] =
    useState<AnalysisResult | null>(null)

  // DATA RIWAYAT
  const [inspections, setInspections] = useState<InspectionRecord[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [searchHistory, setSearchHistory] = useState('')
  const [selectedInspection, setSelectedInspection] =
    useState<InspectionDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  // WARNA TEMA
  const pageBg = darkMode
    ? 'bg-slate-950 text-slate-100'
    : 'bg-slate-100 text-slate-900'

  const sidebarBg = darkMode
    ? 'bg-slate-900 border-slate-800'
    : 'bg-white border-slate-200'

  const headerBg = darkMode
    ? 'bg-slate-900/90 border-slate-800'
    : 'bg-white border-slate-200'

  const panelBg = darkMode
    ? 'bg-slate-900 border-slate-800'
    : 'bg-white border-slate-200'

  const secondaryBg = darkMode
    ? 'bg-slate-800/70'
    : 'bg-slate-100'

  const inputStyle = darkMode
    ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'

  const mutedText = darkMode ? 'text-slate-400' : 'text-slate-600'
  const subtleText = 'text-slate-500'
  const dividerColor = darkMode ? 'border-slate-800' : 'border-slate-200'

  // AMBIL DATA RIWAYAT DARI POSTGRESQL
  const fetchInspections = async () => {
    setHistoryLoading(true)
    setHistoryError('')

    try {
      const response = await fetch(`${API_URL}/api/inspections`)
      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal mengambil riwayat inspeksi.')
      }

      setInspections(
        Array.isArray(data.inspections) ? data.inspections : []
      )
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : 'Tidak dapat mengambil riwayat inspeksi.'
      )
    } finally {
      setHistoryLoading(false)
    }
  }

  useEffect(() => {
    fetchInspections()
  }, [])

  // PERBARUI RIWAYAT SETELAH INSPEKSI BARU
  useEffect(() => {
    if (analysisResult?.inspection_id) {
      fetchInspections()
    }
  }, [analysisResult?.inspection_id])

  // FILTER RIWAYAT
  const filteredInspections = inspections.filter((item) => {
    const query = searchHistory.trim().toLowerCase()

    if (!query) return true

    return (
      String(item.id).includes(query) ||
      item.asset_id.toLowerCase().includes(query) ||
      item.location.toLowerCase().includes(query) ||
      displayDetectedClasses(item.detected_classes)
        .join(' ')
        .toLowerCase()
        .includes(query)
    )
  })

  // STATISTIK DASHBOARD
  const totalInspections = inspections.length

  const totalNormal = inspections.filter((item) =>
    item.detected_classes.includes('Normal')
  ).length

  const totalRusak = inspections.filter((item) =>
    item.detected_classes.includes('Retak') ||
    item.detected_classes.includes('Pecah')
  ).length

  // DAFTAR LOKASI ASET TERBARU
  // Satu ID isolator ditampilkan satu kali berdasarkan inspeksi terbaru.
  const latestLocationAssets = Object.values(
    inspections.reduce<Record<string, InspectionRecord>>((latest, item) => {
      const key = item.asset_id.trim().toLowerCase()
      const current = latest[key]

      if (
        !current ||
        new Date(item.inspected_at).getTime() >
          new Date(current.inspected_at).getTime()
      ) {
        latest[key] = item
      }

      return latest
    }, {})
  ).sort(
    (a, b) =>
      new Date(b.inspected_at).getTime() -
      new Date(a.inspected_at).getTime()
  )

  // ========================================
  // PRIORITAS PERBAIKAN
  // ========================================
  // Menggunakan inspeksi terbaru setiap aset.
  // Kelas asli Retak dan Pecah tetap dipakai untuk
  // menentukan tingkat prioritas perbaikan.

  const priorityRepairs = latestLocationAssets
    .filter((item) =>
      item.detected_classes.includes('Retak') ||
      item.detected_classes.includes('Pecah')
    )
    .map((item) => {
      const hasPecah = item.detected_classes.includes('Pecah')

      return {
        ...item,
        damage: hasPecah ? 'Pecah' : 'Retak',
        priority: hasPecah ? 'Tinggi' : 'Sedang',
        action: hasPecah
          ? 'Penggantian isolator segera'
          : 'Pemeriksaan dan penggantian terencana',
      }
    })
    .sort((a, b) => {
      if (a.priority === b.priority) {
        return (
          new Date(b.inspected_at).getTime() -
          new Date(a.inspected_at).getTime()
        )
      }

      return a.priority === 'Tinggi' ? -1 : 1
    })

  // AMBIL DETAIL INSPEKSI
  const openInspectionDetail = async (inspectionId: number) => {
    setDetailLoading(true)
    setHistoryError('')
    setSelectedInspection(null)

    try {
      const response = await fetch(
        `${API_URL}/api/inspections/${inspectionId}`
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal mengambil detail inspeksi.')
      }

      setSelectedInspection(data.inspection as InspectionDetail)
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : 'Tidak dapat mengambil detail inspeksi.'
      )
    } finally {
      setDetailLoading(false)
    }
  }

  // PREVIEW FOTO
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl('')
      return
    }

    const url = URL.createObjectURL(selectedFile)
    setPreviewUrl(url)

    return () => URL.revokeObjectURL(url)
  }, [selectedFile])

  // VALIDASI FOTO
  const handleFile = (file?: File) => {
    if (!file) return

    const allowedTypes = ['image/jpeg', 'image/png']

    if (!allowedTypes.includes(file.type)) {
      setErrorMessage('Format file harus JPG, JPEG, atau PNG.')
      return
    }

    if (file.size > 10 * 1024 * 1024) {
      setErrorMessage('Ukuran foto maksimal 10 MB.')
      return
    }

    setSelectedFile(file)
    setAnalysisResult(null)
    setErrorMessage('')
  }

  const handleRemoveFile = () => {
    setSelectedFile(null)
    setAnalysisResult(null)
    setErrorMessage('')
  }

  // ANALISIS YOLO DAN SIMPAN KE DATABASE
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!selectedFile) {
      setErrorMessage('Silakan pilih foto isolator terlebih dahulu.')
      return
    }

    if (!assetId.trim() || !location.trim()) {
      setErrorMessage('ID isolator dan lokasi wajib diisi.')
      return
    }

    setIsAnalyzing(true)
    setErrorMessage('')
    setAnalysisResult(null)

    try {
      const formData = new FormData()
      formData.append('image', selectedFile)
      formData.append('asset_id', assetId.trim())
      formData.append('location', location.trim())

      const response = await fetch(`${API_URL}/api/predict`, {
        method: 'POST',
        body: formData,
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Analisis gagal.')
      }

      setAnalysisResult(data as AnalysisResult)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Tidak dapat terhubung ke server VOLTARA.'
      )
    } finally {
      setIsAnalyzing(false)
    }
  }

  // RESET FORM
  const handleReset = () => {
    setSelectedFile(null)
    setAssetId('')
    setLocation('')
    setErrorMessage('')
    setAnalysisResult(null)
    setIsDragging(false)
  }

  return (
    <div className={`min-h-screen flex transition-colors duration-300 ${pageBg}`}>

      {/* SIDEBAR */}
      <aside
        className={`${
          sidebarOpen ? 'w-64' : 'w-20'
        } ${sidebarBg} border-r flex flex-col transition-all duration-300 shrink-0`}
      >
        <div className={`h-20 px-5 flex items-center gap-3 border-b ${dividerColor}`}>
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shrink-0">
            <Zap size={23} className="text-white" />
          </div>

          {sidebarOpen && (
            <div>
              <h1 className="text-lg font-bold tracking-wider">VOLTARA</h1>
              <p className="text-[9px] text-blue-500 tracking-widest">
                INSULATOR MONITORING
              </p>
            </div>
          )}
        </div>

        <div className="px-4 py-6">
          {sidebarOpen && (
            <p className={`text-xs font-semibold mb-4 tracking-widest ${subtleText}`}>
              MAIN MENU
            </p>
          )}

          <nav className="space-y-2">
            {navigation.map((item) => {
              const Icon = item.icon
              const active = activePage === item.name

              return (
                <button
                  key={item.name}
                  onClick={() => setActivePage(item.name)}
                  title={!sidebarOpen ? item.name : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-950/20'
                      : darkMode
                        ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon size={19} className="shrink-0" />
                  {sidebarOpen && (
                    <span className="text-left">{item.name}</span>
                  )}
                </button>
              )
            })}
          </nav>
        </div>

        <div className={`mt-auto p-4 border-t ${dividerColor}`}>
          {sidebarOpen && (
            <p className={`text-xs ${subtleText}`}>VOLTARA Platform</p>
          )}
          <p className={`text-xs mt-1 ${subtleText}`}>Version 1.0.0</p>
        </div>
      </aside>

      {/* KONTEN UTAMA */}
      <main className="flex-1 min-w-0">

        {/* HEADER */}
        <header className={`min-h-20 border-b px-6 flex items-center justify-between ${headerBg}`}>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className={`p-2 rounded-lg transition ${
                darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
              title="Buka atau tutup sidebar"
            >
              <Menu size={21} />
            </button>

            <div>
              <p className={`text-xs ${subtleText}`}>
                VOLTARA / Monitoring System
              </p>
              <h2 className="font-semibold text-lg">{activePage}</h2>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div
              className={`hidden md:flex items-center gap-2 px-3 py-2 rounded-lg text-xs ${
                backendOnline
                  ? 'bg-emerald-500/10 text-emerald-500'
                  : 'bg-amber-500/10 text-amber-500'
              }`}
              title={backendOnline ? 'Backend dan model aktif' : 'Backend belum terhubung'}
            >
              {backendOnline ? <Wifi size={15} /> : <WifiOff size={15} />}
              {backendOnline ? 'AI Connected' : 'AI Offline'}
            </div>

            <button
              onClick={() => setDarkMode((current) => !current)}
              title={darkMode ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
              className={`p-2 rounded-lg transition ${
                darkMode
                  ? 'hover:bg-slate-800 text-yellow-400'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              {darkMode ? <Sun size={20} /> : <Moon size={20} />}
            </button>

            <button
              onClick={() => {
                fetchInspections()
              }}
              className={`p-2 rounded-lg transition ${mutedText} ${
                darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
              title="Refresh data"
            >
              <RefreshCw size={19} />
            </button>

            <button
              className={`p-2 rounded-lg transition ${mutedText} ${
                darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
              title="Notifikasi"
            >
              <Bell size={20} />
            </button>

            <div className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center font-bold text-white">
              V
            </div>
          </div>
        </header>

        {/* PAGE CONTENT */}
        <section className="p-6 md:p-8">
          <div className="mb-8">
            <p className="text-blue-500 text-sm font-medium mb-2">
              ELECTRICAL ASSET MONITORING
            </p>

            <h1 className="text-2xl md:text-3xl font-bold">
              {activePage}
            </h1>

            <p className={`mt-2 text-sm ${mutedText}`}>
              Sistem monitoring dan inspeksi kondisi isolator jaringan listrik.
            </p>
          </div>

          {/* ================================= */}
          {/* DASHBOARD */}
          {/* ================================= */}

          {activePage === 'Dashboard' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

              <div className={`lg:col-span-2 border rounded-2xl p-6 ${panelBg}`}>
                <div className="flex items-center gap-3 mb-6">
                  <div className="p-3 rounded-xl bg-blue-500/10 text-blue-500">
                    <Activity size={23} />
                  </div>

                  <div>
                    <h3 className="font-semibold">Monitoring Overview</h3>
                    <p className={`text-xs ${subtleText}`}>
                      Ringkasan kondisi aset isolator
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    {
                      label: 'Total Inspeksi',
                      value: totalInspections,
                      tone: 'text-blue-500',
                    },
                    {
                      label: 'Normal',
                      value: totalNormal,
                      tone: 'text-emerald-500',
                    },
                    {
                      label: 'Isolator Rusak',
                      value: totalRusak,
                      tone: 'text-red-500',
                    },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className={`rounded-xl p-4 ${secondaryBg}`}
                    >
                      <p className={`text-xs ${mutedText}`}>{stat.label}</p>
                      <p className={`text-2xl font-bold mt-2 ${stat.tone}`}>
                        {stat.value}
                      </p>
                    </div>
                  ))}
                </div>

                <p className={`text-xs mt-4 ${mutedText}`}>
                  Statistik dihitung berdasarkan kelas yang ditemukan pada
                  setiap inspeksi dan tersimpan di database.
                </p>
              </div>

              <div className={`border rounded-2xl p-6 ${panelBg}`}>
                <h3 className="font-semibold mb-2">Status Sistem</h3>

                <p className={`text-xs mb-6 ${subtleText}`}>
                  Informasi ketersediaan layanan AI
                </p>

                <div className={`flex items-center gap-3 p-4 rounded-xl ${secondaryBg}`}>
                  <div
                    className={`w-2 h-2 rounded-full ${
                      backendOnline ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-medium">
                      {backendOnline
                        ? 'AI Backend Aktif'
                        : 'Menunggu Koneksi Backend'}
                    </p>
                    <p className={`text-xs mt-1 ${mutedText}`}>
                      {backendOnline
                        ? 'Model YOLO dan database berhasil terhubung'
                        : 'Jalankan Flask dan pastikan database aktif'}
                    </p>
                  </div>
                </div>

                <div className={`mt-5 text-sm ${mutedText}`}>
                  Data diperbarui berdasarkan hasil inspeksi yang tersimpan.
                </div>
              </div>

              <div className={`lg:col-span-3 border rounded-2xl p-6 ${panelBg}`}>
                <div className="flex justify-between items-center mb-5">
                  <h3 className="font-semibold">
                    Aktivitas Inspeksi Terbaru
                  </h3>

                  <button
                    onClick={() => setActivePage('Riwayat Inspeksi')}
                    className="text-blue-500 text-sm hover:underline"
                  >
                    Lihat semua
                  </button>
                </div>

                {historyLoading ? (
                  <div className={`py-8 text-center text-sm ${mutedText}`}>
                    <LoaderCircle className="inline animate-spin mr-2" size={18} />
                    Memuat aktivitas inspeksi...
                  </div>
                ) : inspections.length === 0 ? (
                  <div className={`py-8 text-center text-sm ${mutedText}`}>
                    Belum ada riwayat inspeksi tersimpan.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {inspections.slice(0, 5).map((item) => (
                      <button
                        key={item.id}
                        onClick={() => {
                          setActivePage('Riwayat Inspeksi')
                          openInspectionDetail(item.id)
                        }}
                        className={`w-full text-left p-4 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${secondaryBg} hover:ring-1 hover:ring-blue-500 transition`}
                      >
                        <div>
                          <p className="font-semibold text-sm">
                            {item.asset_id}
                          </p>
                          <p className={`text-xs mt-1 ${mutedText}`}>
                            {item.location}
                          </p>
                        </div>

                        <div className="sm:text-right">
                          <p className="text-xs font-medium">
                            {displayDetectedClasses(item.detected_classes).join(', ') ||
                              'Tidak ada deteksi'}
                          </p>
                          <p className={`text-xs mt-1 ${mutedText}`}>
                            {new Date(item.inspected_at).toLocaleString('id-ID')}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================= */}
          {/* INSPEKSI ISOLATOR */}
          {/* ================================= */}

          {activePage === 'Inspeksi Isolator' && (
            <div className="max-w-5xl">
              <div className={`border rounded-2xl p-6 md:p-8 ${panelBg}`}>
                <div className="mb-7">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <h3 className="text-xl font-semibold">
                      Upload Foto Isolator
                    </h3>

                    <span
                      className={`text-xs px-3 py-1.5 rounded-full ${
                        backendOnline
                          ? 'bg-emerald-500/10 text-emerald-500'
                          : 'bg-amber-500/10 text-amber-500'
                      }`}
                    >
                      {backendOnline ? 'AI Siap Digunakan' : 'AI Belum Terhubung'}
                    </span>
                  </div>

                  <p className={`text-sm mt-2 ${mutedText}`}>
                    Unggah foto isolator untuk mendeteksi kondisi Normal
                    atau Isolator Rusak menggunakan model YOLO.
                  </p>
                </div>

                <form onSubmit={handleSubmit}>
                  {!selectedFile ? (
                    <div
                      onDragOver={(event) => {
                        event.preventDefault()
                        setIsDragging(true)
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={(event) => {
                        event.preventDefault()
                        setIsDragging(false)
                        handleFile(event.dataTransfer.files?.[0])
                      }}
                      className={`border-2 border-dashed rounded-2xl p-8 md:p-12 text-center transition ${
                        isDragging
                          ? 'border-blue-500 bg-blue-500/10'
                          : darkMode
                            ? 'border-slate-700 hover:border-blue-500'
                            : 'border-slate-300 hover:border-blue-500'
                      }`}
                    >
                      <div className="w-16 h-16 rounded-2xl bg-blue-500/10 text-blue-500 flex items-center justify-center mx-auto mb-5">
                        <ImagePlus size={30} />
                      </div>

                      <h4 className="font-semibold text-lg">
                        Pilih Foto Isolator
                      </h4>

                      <p className={`text-sm mt-2 ${mutedText}`}>
                        Seret dan lepaskan foto ke area ini atau pilih dari perangkat.
                      </p>

                      <label className="inline-flex items-center gap-2 mt-6 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium cursor-pointer transition">
                        <Upload size={17} />
                        Pilih Foto

                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                          className="hidden"
                          disabled={isAnalyzing}
                          onChange={(event) => {
                            handleFile(event.target.files?.[0])
                            event.target.value = ''
                          }}
                        />
                      </label>

                      <p className={`text-xs mt-4 ${subtleText}`}>
                        Format JPG, JPEG, atau PNG. Maksimal 10 MB.
                      </p>
                    </div>
                  ) : (
                    <div className={`border rounded-2xl p-5 ${secondaryBg}`}>
                      <div className="flex items-center justify-between gap-3 mb-4">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileImage size={20} className="text-blue-500 shrink-0" />

                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">
                              {selectedFile.name}
                            </p>
                            <p className={`text-xs ${mutedText}`}>
                              {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={handleRemoveFile}
                          disabled={isAnalyzing}
                          className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 disabled:opacity-50"
                          title="Hapus foto"
                        >
                          <X size={19} />
                        </button>
                      </div>

                      {previewUrl && (
                        <img
                          src={previewUrl}
                          alt="Preview foto isolator"
                          className="w-full max-h-[400px] object-contain rounded-xl bg-black"
                        />
                      )}
                    </div>
                  )}

                  {/* INFORMASI ASET */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-8">
                    <div>
                      <label className="block text-sm font-medium mb-2">
                        ID Isolator
                      </label>

                      <input
                        type="text"
                        value={assetId}
                        disabled={isAnalyzing}
                        onChange={(event) => setAssetId(event.target.value)}
                        placeholder="Masukkan ID aset isolator"
                        className={`w-full border rounded-xl px-4 py-3 text-sm outline-none focus:border-blue-500 ${inputStyle}`}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-2">
                        Lokasi Inspeksi
                      </label>

                      <div className="relative">
                        <MapPin
                          size={17}
                          className={`absolute left-4 top-3.5 ${subtleText}`}
                        />

                        <input
                          type="text"
                          value={location}
                          disabled={isAnalyzing}
                          onChange={(event) => setLocation(event.target.value)}
                          placeholder="Masukkan alamat lokasi aktual"
                          className={`w-full border rounded-xl pl-11 pr-4 py-3 text-sm outline-none focus:border-blue-500 ${inputStyle}`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* WAKTU */}
                  <div className={`mt-5 p-4 rounded-xl flex items-center gap-3 ${secondaryBg}`}>
                    <CalendarClock size={20} className="text-blue-500" />

                    <div>
                      <p className="text-sm font-medium">Waktu Upload</p>
                      <p className={`text-xs mt-1 ${mutedText}`}>
                        Waktu inspeksi dicatat saat data disimpan ke sistem.
                      </p>
                    </div>
                  </div>

                  {/* ERROR */}
                  {errorMessage && (
                    <div className="mt-5 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-sm">
                      {errorMessage}
                    </div>
                  )}

                  {/* HASIL ANALISIS */}
                  {analysisResult && (
                    <div
                      className={`mt-8 p-5 rounded-2xl border ${
                        darkMode
                          ? 'bg-slate-800/50 border-slate-700'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-5">
                        <CheckCircle2 size={22} className="text-emerald-500" />
                        <h3 className="text-lg font-bold">
                          Hasil Analisis Isolator
                        </h3>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
                        <div className={`p-4 rounded-xl ${secondaryBg}`}>
                          <p className={`text-xs ${mutedText}`}>Total Deteksi</p>
                          <p className="text-2xl font-bold mt-1">
                            {analysisResult.total_detections}
                          </p>
                        </div>

                        <div className={`p-4 rounded-xl ${secondaryBg}`}>
                          <p className={`text-xs ${mutedText}`}>
                            Kelas Terdeteksi
                          </p>
                          <p className="text-sm font-semibold mt-2">
                            {analysisResult.detected_classes.length > 0
                              ? displayDetectedClasses(analysisResult.detected_classes).join(', ')
                              : 'Tidak ada objek terdeteksi'}
                          </p>
                        </div>
                      </div>

                      <h4 className="font-semibold mb-3">
                        Gambar Hasil Deteksi
                      </h4>

                      <img
                        src={analysisResult.annotated_image}
                        alt="Hasil deteksi YOLO"
                        className="w-full max-h-[500px] object-contain rounded-xl bg-black"
                      />

                      <h4 className="font-semibold mt-6 mb-3">
                        Detail Deteksi
                      </h4>

                      {analysisResult.detections.length === 0 ? (
                        <p className={`text-sm ${mutedText}`}>
                          Model tidak menemukan objek pada foto ini.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {analysisResult.detections.map((item, index) => (
                            <div
                              key={index}
                              className={`p-4 rounded-xl ${secondaryBg}`}
                            >
                              <div className="flex justify-between items-center gap-3">
                                <span className="font-semibold">
                                  {displayClassName(item.class_name)}
                                </span>

                                <span className="text-blue-500 font-bold">
                                  {item.confidence_percent.toFixed(2)}%
                                </span>
                              </div>

                              <p className={`text-xs mt-2 ${mutedText}`}>
                                Bounding Box: {item.box.x1.toFixed(1)},{' '}
                                {item.box.y1.toFixed(1)},{' '}
                                {item.box.x2.toFixed(1)},{' '}
                                {item.box.y2.toFixed(1)}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <p className={`text-xs mt-5 ${mutedText}`}>
                        ID Inspeksi: {analysisResult.inspection_id} | ID Isolator:{' '}
                        {analysisResult.asset_id} | Lokasi: {analysisResult.location}
                      </p>

                      <p className={`text-xs mt-2 ${mutedText}`}>
                        Waktu Inspeksi:{' '}
                        {new Date(analysisResult.inspected_at).toLocaleString('id-ID')}
                      </p>

                      <p className={`text-xs mt-2 ${subtleText}`}>
                        Hasil prediksi AI berhasil disimpan ke database VOLTARA.
                      </p>
                    </div>
                  )}

                  {/* TOMBOL FORM */}
                  <div className="mt-8 flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      onClick={handleReset}
                      disabled={isAnalyzing}
                      className={`px-5 py-3 rounded-xl border text-sm transition disabled:opacity-50 ${
                        darkMode
                          ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Reset Form
                    </button>

                    <button
                      type="submit"
                      disabled={isAnalyzing || !backendOnline}
                      className="flex-1 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-sm transition"
                    >
                      {isAnalyzing ? (
                        <>
                          <LoaderCircle
                            size={18}
                            className="inline mr-2 animate-spin"
                          />
                          Sedang Menganalisis...
                        </>
                      ) : (
                        <>
                          <ScanSearch size={18} className="inline mr-2" />
                          Analisis Isolator
                        </>
                      )}
                    </button>
                  </div>

                  <p className={`text-xs mt-4 text-center ${subtleText}`}>
                    Foto dikirim ke Flask API lokal untuk diproses menggunakan model YOLO.
                  </p>
                </form>
              </div>
            </div>
          )}

          {/* ================================= */}
          {/* DAFTAR LOKASI ASET ISOLATOR */}
          {/* ================================= */}

          {activePage === 'Daftar Lokasi Aset Isolator' && (
            <div className={`border rounded-2xl p-5 ${panelBg}`}>
              <div className="mb-5">
                <h3 className="font-semibold text-lg">
                  Daftar Lokasi Aset Isolator
                </h3>

                <p className={`text-sm mt-1 ${mutedText}`}>
                  Daftar lokasi aset berdasarkan data inspeksi terbaru
                  yang tersimpan di database VOLTARA.
                </p>
              </div>

              {historyLoading ? (
                <div className={`py-12 text-center ${mutedText}`}>
                  <LoaderCircle
                    className="inline animate-spin mr-2"
                    size={18}
                  />
                  Memuat daftar lokasi aset...
                </div>
              ) : latestLocationAssets.length === 0 ? (
                <div className={`py-12 text-center ${mutedText}`}>
                  Belum ada data lokasi aset isolator.
                  Silakan lakukan inspeksi terlebih dahulu.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] text-sm">
                    <thead>
                      <tr className={`text-left border-b ${dividerColor} ${mutedText}`}>
                        <th className="py-3 px-3">No.</th>
                        <th className="py-3 px-3">ID Isolator</th>
                        <th className="py-3 px-3">Lokasi Aset</th>
                        <th className="py-3 px-3">Kondisi Terakhir</th>
                        <th className="py-3 px-3">Waktu Inspeksi</th>
                      </tr>
                    </thead>

                    <tbody>
                      {latestLocationAssets.map((item, index) => {
                        const classes = displayDetectedClasses(item.detected_classes)

                        const condition = classes.includes('Isolator Rusak')
                          ? 'Isolator Rusak'
                          : classes.includes('Normal')
                            ? 'Normal'
                            : 'Belum Terklasifikasi'

                        return (
                          <tr
                            key={item.id}
                            className={`border-b ${dividerColor}`}
                          >
                            <td className="py-3 px-3">{index + 1}</td>

                            <td className="py-3 px-3 font-medium">
                              {item.asset_id}
                            </td>

                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <MapPin size={16} className="text-blue-500" />
                                {item.location}
                              </div>
                            </td>

                            <td className="py-3 px-3">
                              <span
                                className={
                                  condition === 'Normal'
                                    ? 'text-emerald-500 font-medium'
                                    : condition === 'Isolator Rusak'
                                      ? 'text-red-500 font-medium'
                                      : 'text-slate-500 font-medium'
                                }
                              >
                                {condition}
                              </span>
                            </td>

                            <td className="py-3 px-3 whitespace-nowrap">
                              {new Date(item.inspected_at).toLocaleString('id-ID')}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================================= */}
          {/* REKOMENDASI TREATMENT */}
          {/* ================================= */}

          {activePage === 'Rekomendasi Treatment' && (
            <div className="space-y-5">
              <div className={`border rounded-2xl p-5 ${panelBg}`}>
                <div className="mb-5">
                  <h3 className="font-semibold text-lg">
                    Rekomendasi Treatment Isolator
                  </h3>

                  <p className={`text-sm mt-1 ${mutedText}`}>
                    Rekomendasi tindakan berdasarkan hasil inspeksi terbaru setiap aset.
                  </p>
                </div>

                {historyLoading ? (
                  <div className={`py-12 text-center ${mutedText}`}>
                    <LoaderCircle
                      className="inline animate-spin mr-2"
                      size={18}
                    />
                    Memuat rekomendasi treatment...
                  </div>
                ) : latestLocationAssets.length === 0 ? (
                  <div className={`py-12 text-center ${mutedText}`}>
                    Belum ada data inspeksi untuk dibuatkan rekomendasi treatment.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {latestLocationAssets.map((item) => {
                      const classes = displayDetectedClasses(
                        item.detected_classes
                      )

                      const isDamaged = classes.includes('Isolator Rusak')
                      const isNormal = classes.includes('Normal')

                      const condition = isDamaged
                        ? 'Isolator Rusak'
                        : isNormal
                          ? 'Normal'
                          : 'Belum Terklasifikasi'

                      return (
                        <div
                          key={item.id}
                          className={`border rounded-xl p-5 ${
                            darkMode
                              ? 'border-slate-700'
                              : 'border-slate-200'
                          }`}
                        >
                          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                            <div>
                              <h4 className="font-semibold">
                                {item.asset_id}
                              </h4>

                              <p className={`text-sm mt-1 ${mutedText}`}>
                                <MapPin
                                  size={14}
                                  className="inline mr-1"
                                />
                                {item.location}
                              </p>

                              <p className={`text-xs mt-2 ${mutedText}`}>
                                Inspeksi terakhir:{' '}
                                {new Date(
                                  item.inspected_at
                                ).toLocaleString('id-ID')}
                              </p>
                            </div>

                            <span
                              className={`inline-flex w-fit px-3 py-1.5 rounded-full text-xs font-semibold ${
                                isDamaged
                                  ? 'bg-red-500/10 text-red-500'
                                  : isNormal
                                    ? 'bg-emerald-500/10 text-emerald-500'
                                    : 'bg-slate-500/10 text-slate-500'
                              }`}
                            >
                              {condition}
                            </span>
                          </div>

                          <div className={`mt-4 p-4 rounded-xl ${secondaryBg}`}>
                            {isDamaged ? (
                              <>
                                <h5 className="font-semibold text-red-500 mb-3">
                                  Rekomendasi: Penggantian Isolator
                                </h5>

                                <ul className={`list-disc pl-5 space-y-2 text-sm ${mutedText}`}>
                                  <li>
                                    Ganti isolator yang mengalami keretakan
                                    atau pecah dengan unit baru sesuai spesifikasi.
                                  </li>

                                  <li>
                                    Periksa kondisi fitting, pengikat,
                                    dan komponen instalasi terkait.
                                  </li>

                                  <li>
                                    Lakukan pemeriksaan dan pengujian
                                    setelah penggantian sebelum aset
                                    dioperasikan kembali.
                                  </li>

                                  <li>
                                    Dokumentasikan hasil perbaikan
                                    sebagai riwayat pemeliharaan.
                                  </li>
                                </ul>
                              </>
                            ) : isNormal ? (
                              <>
                                <h5 className="font-semibold text-emerald-500 mb-3">
                                  Rekomendasi: Pembersihan dan Perlindungan
                                </h5>

                                <ul className={`list-disc pl-5 space-y-2 text-sm ${mutedText}`}>
                                  <li>
                                    Bersihkan permukaan isolator dari debu,
                                    kotoran, dan kontaminasi.
                                  </li>

                                  <li>
                                    Lakukan perlindungan permukaan sesuai
                                    material dan rekomendasi pabrikan.
                                  </li>

                                  <li>
                                    Periksa kondisi fisik isolator secara
                                    berkala untuk mendeteksi kerusakan sejak dini.
                                  </li>

                                  <li>
                                    Catat kegiatan pembersihan dan
                                    pemeliharaan sebagai dokumentasi aset.
                                  </li>
                                </ul>
                              </>
                            ) : (
                              <>
                                <h5 className="font-semibold text-slate-500 mb-2">
                                  Belum Ada Rekomendasi
                                </h5>

                                <p className={`text-sm ${mutedText}`}>
                                  Belum terdapat kelas deteksi Normal,
                                  Retak, atau Pecah pada inspeksi terbaru.
                                  Lakukan pemeriksaan ulang untuk memperoleh
                                  rekomendasi.
                                </p>
                              </>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================= */}
          {/* RIWAYAT INSPEKSI */}
          {/* ================================= */}

          {activePage === 'Riwayat Inspeksi' && (
            <div className="space-y-5">
              <div className={`border rounded-2xl p-5 ${panelBg}`}>
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-lg">
                      Data Riwayat Inspeksi
                    </h3>
                    <p className={`text-sm mt-1 ${mutedText}`}>
                      Seluruh data berasal dari database PostgreSQL VOLTARA.
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search
                        size={17}
                        className={`absolute left-3 top-3 ${subtleText}`}
                      />

                      <input
                        value={searchHistory}
                        onChange={(event) =>
                          setSearchHistory(event.target.value)
                        }
                        placeholder="Cari ID aset, lokasi, kelas..."
                        className={`w-full md:w-72 border rounded-xl pl-10 pr-4 py-2.5 text-sm outline-none focus:border-blue-500 ${inputStyle}`}
                      />
                    </div>

                    <button
                      onClick={() => setSearchHistory('')}
                      className={`px-3 rounded-xl border text-sm ${
                        darkMode
                          ? 'border-slate-700 hover:bg-slate-800'
                          : 'border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Reset
                    </button>
                  </div>
                </div>

                {historyError && (
                  <div className="mt-4 p-3 rounded-xl bg-red-500/10 text-red-500 text-sm">
                    {historyError}
                  </div>
                )}

                {historyLoading ? (
                  <div className={`py-12 text-center ${mutedText}`}>
                    <LoaderCircle
                      className="inline animate-spin mr-2"
                      size={18}
                    />
                    Memuat data inspeksi...
                  </div>
                ) : filteredInspections.length === 0 ? (
                  <div className={`py-12 text-center ${mutedText}`}>
                    {inspections.length === 0
                      ? 'Belum ada data inspeksi di database.'
                      : 'Tidak ada data yang cocok dengan pencarian.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto mt-5">
                    <table className="w-full min-w-[760px] text-sm">
                      <thead>
                        <tr
                          className={`text-left border-b ${dividerColor} ${mutedText}`}
                        >
                          <th className="py-3 px-3">ID</th>
                          <th className="py-3 px-3">ID Isolator</th>
                          <th className="py-3 px-3">Lokasi</th>
                          <th className="py-3 px-3">Hasil Deteksi</th>
                          <th className="py-3 px-3">Total</th>
                          <th className="py-3 px-3">Waktu</th>
                          <th className="py-3 px-3">Detail</th>
                        </tr>
                      </thead>

                      <tbody>
                        {filteredInspections.map((item) => (
                          <tr
                            key={item.id}
                            className={`border-b ${dividerColor}`}
                          >
                            <td className="py-3 px-3">#{item.id}</td>

                            <td className="py-3 px-3 font-medium">
                              {item.asset_id}
                            </td>

                            <td className="py-3 px-3">
                              {item.location}
                            </td>

                            <td className="py-3 px-3">
                              {item.detected_classes.length
                                ? displayDetectedClasses(item.detected_classes).join(', ')
                                : 'Tidak terdeteksi'}
                            </td>

                            <td className="py-3 px-3">
                              {item.total_detections}
                            </td>

                            <td className="py-3 px-3 whitespace-nowrap">
                              {new Date(item.inspected_at).toLocaleString('id-ID')}
                            </td>

                            <td className="py-3 px-3">
                              <button
                                onClick={() =>
                                  openInspectionDetail(item.id)
                                }
                                className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs"
                              >
                                Lihat
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* LOADING DETAIL */}
              {detailLoading && (
                <div className={`border rounded-2xl p-6 ${panelBg} ${mutedText}`}>
                  <LoaderCircle
                    className="inline animate-spin mr-2"
                    size={18}
                  />
                  Memuat detail inspeksi...
                </div>
              )}

              {/* DETAIL INSPEKSI */}
              {selectedInspection && (
                <div className={`border rounded-2xl p-5 md:p-6 ${panelBg}`}>
                  <div className="flex items-center justify-between gap-3 mb-5">
                    <div>
                      <h3 className="font-semibold text-lg">
                        Detail Inspeksi #{selectedInspection.id}
                      </h3>

                      <p className={`text-sm mt-1 ${mutedText}`}>
                        {selectedInspection.asset_id} ·{' '}
                        {selectedInspection.location}
                      </p>
                    </div>

                    <button
                      onClick={() => setSelectedInspection(null)}
                      className={`p-2 rounded-lg ${
                        darkMode
                          ? 'hover:bg-slate-800'
                          : 'hover:bg-slate-100'
                      }`}
                      aria-label="Tutup detail"
                    >
                      <X size={20} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* FOTO ASLI */}
                    <div>
                      <p className="font-medium mb-3">
                        Foto Inspeksi Asli
                      </p>

                      <img
                        src={`${API_URL}/api/uploads/${encodeURIComponent(
                          selectedInspection.image_filename
                        )}`}
                        alt={`Foto isolator ${selectedInspection.asset_id}`}
                        className="w-full max-h-[420px] object-contain rounded-xl bg-black"
                        onError={(event) => {
                          event.currentTarget.alt = 'Foto inspeksi tidak dapat dimuat'
                        }}
                      />
                    </div>

                    {/* INFORMASI DETAIL */}
                    <div>
                      <div className={`p-4 rounded-xl ${secondaryBg} mb-4`}>
                        <p className={`text-xs ${mutedText}`}>
                          Waktu Inspeksi
                        </p>

                        <p className="font-medium mt-1">
                          {new Date(
                            selectedInspection.inspected_at
                          ).toLocaleString('id-ID')}
                        </p>

                        <p className={`text-xs mt-3 ${mutedText}`}>
                          Total Deteksi
                        </p>

                        <p className="text-2xl font-bold mt-1">
                          {selectedInspection.total_detections}
                        </p>

                        <p className={`text-xs mt-3 ${mutedText}`}>
                          Kelas Terdeteksi
                        </p>

                        <p className="font-medium mt-1">
                          {displayDetectedClasses(selectedInspection.detected_classes).join(', ') ||
                            'Tidak ada objek terdeteksi'}
                        </p>
                      </div>

                      <h4 className="font-semibold mb-3">
                        Rincian Deteksi
                      </h4>

                      {selectedInspection.detections.length === 0 ? (
                        <p className={`text-sm ${mutedText}`}>
                          Tidak ada objek yang terdeteksi pada inspeksi ini.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {selectedInspection.detections.map((detection) => (
                            <div
                              key={detection.id}
                              className={`p-3 rounded-xl ${secondaryBg}`}
                            >
                              <div className="flex justify-between gap-3">
                                <span className="font-medium">
                                  {displayClassName(detection.class_name)}
                                </span>

                                <span className="text-blue-500 font-semibold">
                                  {(detection.confidence * 100).toFixed(2)}%
                                </span>
                              </div>

                              <p className={`text-xs mt-2 ${mutedText}`}>
                                Bounding Box:{' '}
                                {detection.box.x1.toFixed(1)},{' '}
                                {detection.box.y1.toFixed(1)},{' '}
                                {detection.box.x2.toFixed(1)},{' '}
                                {detection.box.y2.toFixed(1)}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================================= */}
          {/* PRIORITAS PERBAIKAN */}
          {/* ================================= */}

          {activePage === 'Prioritas Perbaikan' && (
            <div className="space-y-5">

              {/* RINGKASAN PRIORITAS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                <div className={`border rounded-2xl p-5 ${panelBg}`}>
                  <p className={`text-sm ${mutedText}`}>
                    Total Isolator Rusak
                  </p>

                  <p className="text-3xl font-bold text-red-500 mt-2">
                    {priorityRepairs.length}
                  </p>
                </div>

                <div className={`border rounded-2xl p-5 ${panelBg}`}>
                  <p className={`text-sm ${mutedText}`}>
                    Prioritas Tinggi
                  </p>

                  <p className="text-3xl font-bold text-red-500 mt-2">
                    {priorityRepairs.filter(
                      (item) => item.priority === 'Tinggi'
                    ).length}
                  </p>
                </div>

              </div>

              {/* DAFTAR ASET YANG MEMERLUKAN PERBAIKAN */}
              <div className={`border rounded-2xl p-5 ${panelBg}`}>

                <div className="mb-5">
                  <h3 className="text-lg font-semibold">
                    Daftar Prioritas Perbaikan Isolator
                  </h3>

                  <p className={`text-sm mt-1 ${mutedText}`}>
                    Daftar aset berdasarkan hasil inspeksi terbaru.
                    Isolator pecah ditempatkan pada prioritas tertinggi.
                  </p>
                </div>

                {historyLoading ? (
                  <div className={`py-12 text-center ${mutedText}`}>
                    <LoaderCircle
                      className="inline animate-spin mr-2"
                      size={18}
                    />
                    Memuat data prioritas...
                  </div>
                ) : historyError ? (
                  <div className="p-4 rounded-xl bg-red-500/10 text-red-500 text-sm">
                    {historyError}
                  </div>
                ) : priorityRepairs.length === 0 ? (
                  <div className={`py-12 text-center ${mutedText}`}>
                    <CheckCircle2
                      size={38}
                      className="mx-auto mb-3 text-emerald-500"
                    />

                    <p className="font-semibold">
                      Tidak Ada Isolator Rusak
                    </p>

                    <p className="text-sm mt-2">
                      Belum ditemukan aset dengan kondisi Retak atau Pecah
                      berdasarkan inspeksi terbaru.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">

                    {priorityRepairs.map((item) => (
                      <div
                        key={item.id}
                        className={`border rounded-xl p-5 ${
                          darkMode
                            ? 'border-slate-700 bg-slate-800/40'
                            : 'border-slate-200 bg-slate-50'
                        }`}
                      >

                        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">

                          <div className="space-y-2">

                            <div className="flex items-center gap-2 flex-wrap">

                              <h4 className="font-bold text-base">
                                {item.asset_id}
                              </h4>

                              <span
                                className={`text-xs px-3 py-1 rounded-full font-semibold ${
                                  item.priority === 'Tinggi'
                                    ? 'bg-red-500/10 text-red-500'
                                    : 'bg-amber-500/10 text-amber-500'
                                }`}
                              >
                                Prioritas {item.priority}
                              </span>

                            </div>

                            <p className={`text-sm ${mutedText}`}>
                              <MapPin
                                size={15}
                                className="inline mr-1"
                              />
                              {item.location}
                            </p>

                            <p className="text-sm">
                              Kondisi:
                              <span className="font-semibold text-red-500 ml-2">
                                {item.damage}
                              </span>
                            </p>

                            <p className="text-sm">
                              Rekomendasi:
                              <span className="font-medium ml-2">
                                {item.action}
                              </span>
                            </p>

                            <p className={`text-xs ${mutedText}`}>
                              Inspeksi terakhir:{' '}
                              {new Date(item.inspected_at).toLocaleString('id-ID')}
                            </p>

                          </div>

                          <button
                            onClick={() => {
                              setActivePage('Riwayat Inspeksi')
                              openInspectionDetail(item.id)
                            }}
                            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition"
                          >
                            Lihat Detail
                          </button>

                        </div>
                      </div>
                    ))}

                  </div>
                )}

              </div>
            </div>
          )}

          {/* ================================= */}
          {/* HALAMAN LAIN YANG BELUM DIKEMBANGKAN */}
          {/* ================================= */}

          {activePage !== 'Dashboard' &&
            activePage !== 'Daftar Lokasi Aset Isolator' &&
            activePage !== 'Rekomendasi Treatment' &&
            activePage !== 'Inspeksi Isolator' &&
            activePage !== 'Riwayat Inspeksi' &&
            activePage !== 'Prioritas Perbaikan' && (
              <div
                className={`border rounded-2xl p-10 min-h-72 flex flex-col items-center justify-center text-center ${panelBg}`}
              >
                <Activity
                  size={38}
                  className={`${subtleText} mb-4`}
                />

                <h3 className="text-lg font-semibold">
                  {activePage}
                </h3>

                <p className={`text-sm mt-2 max-w-md ${mutedText}`}>
                  Halaman ini belum dikembangkan. Fitur dan data akan
                  ditambahkan pada tahap pengembangan berikutnya.
                </p>
              </div>
            )}

        </section>
      </main>
    </div>
  )
}

export default App