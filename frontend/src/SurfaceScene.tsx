import { Canvas, useFrame, useLoader } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, Color, DataTexture, Mesh, RepeatWrapping, RGBAFormat, SRGBColorSpace, TextureLoader, Vector3 } from 'three'
import type { Direction, Sample } from './types'

export interface SurfaceMesh { side: number; radius_km: number; vertices: ([number, number, number] | null)[] }
export type Look = { az: number; elevation: number }
const radians = Math.PI / 180
const sceneDistance = 100_000

function direction(az: number, elevation: number) {
  const height = elevation * radians
  const heading = az * radians
  return new Vector3(Math.sin(heading) * Math.cos(height), Math.sin(height), -Math.cos(heading) * Math.cos(height))
}

function terrainGeometry(data: SurfaceMesh) {
  const geometry = new BufferGeometry()
  const vertices = new Float32Array(data.vertices.length * 3)
  const uv = new Float32Array(data.vertices.length * 2)
  const triangles: number[] = []
  data.vertices.forEach((point, index) => {
    if (point) {
      vertices.set(point, index * 3)
      uv.set([point[0] / 18, point[2] / 18], index * 2)
    }
  })
  for (let row = 0; row < data.side - 1; row++) {
    for (let col = 0; col < data.side - 1; col++) {
      const a = row * data.side + col
      const b = a + 1, c = a + data.side, d = c + 1
      if (data.vertices[a] && data.vertices[b] && data.vertices[c]) triangles.push(a, b, c)
      if (data.vertices[b] && data.vertices[d] && data.vertices[c]) triangles.push(b, d, c)
    }
  }
  geometry.setAttribute('position', new BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new BufferAttribute(uv, 2))
  geometry.setIndex(triangles)
  geometry.computeVertexNormals()
  return geometry
}

function microtexture() {
  const data = new Uint8Array(32 * 32 * 4)
  for (let i = 0; i < 32 * 32; i++) {
    data.set([128 + Math.round(20 * Math.sin(i * 79.3)), 128 + Math.round(20 * Math.cos(i * 53.7)), 251, 255], i * 4)
  }
  const texture = new DataTexture(data, 32, 32, RGBAFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.needsUpdate = true
  return texture
}

function LunarGround({ mesh }: { mesh: SurfaceMesh }) {
  const geometry = useMemo(() => terrainGeometry(mesh), [mesh])
  const normal = useMemo(microtexture, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => normal.dispose(), [normal])
  return <mesh geometry={geometry} receiveShadow castShadow>
    <meshStandardMaterial color="#8a8782" roughness={1} normalMap={normal} />
  </mesh>
}

function Earth({ sample }: { sample: Sample }) {
  const texture = useLoader(TextureLoader, '/earth-blue-marble.jpg')
  texture.colorSpace = SRGBColorSpace
  const earth = direction(sample.earth.azimuth_deg, sample.earth.elevation_deg)
  const sun = direction(sample.sun.azimuth_deg, sample.sun.elevation_deg)
  const phase = (sample.earth.phase_angle_deg ?? 0) * radians
  const tangent = sun.addScaledVector(earth, -sun.dot(earth)).normalize()
  const illumination = tangent.multiplyScalar(Math.sin(phase)).addScaledVector(earth, -Math.cos(phase))
  const size = Math.tan(sample.earth.angular_radius_deg * radians) * sceneDistance
  const position = earth.clone().multiplyScalar(sceneDistance)
  const uniforms = useMemo(() => ({ worldMap: { value: texture }, lightDirection: { value: new Vector3() } }), [texture])
  uniforms.lightDirection.value.copy(illumination)
  return <mesh position={position}>
    <sphereGeometry args={[size, 42, 24]} />
    <shaderMaterial uniforms={uniforms}
      vertexShader={`varying vec2 vUv; varying vec3 vNormal; void main() {
        vUv = uv; vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`}
      fragmentShader={`uniform sampler2D worldMap; uniform vec3 lightDirection; varying vec2 vUv; varying vec3 vNormal;
        void main() { vec3 color = texture2D(worldMap, vUv).rgb; float lit = max(0.0, dot(normalize(vNormal), lightDirection));
          gl_FragColor = vec4(color * (0.025 + lit * 0.975), 1.0);
          #include <colorspace_fragment>
        }`} />
  </mesh>
}

function SolarDisk({ sun }: { sun: Direction }) {
  const disk = useRef<Mesh>(null)
  const position = direction(sun.azimuth_deg, sun.elevation_deg).multiplyScalar(sceneDistance)
  useEffect(() => { disk.current?.lookAt(0, 0, 0) }, [position])
  return <mesh ref={disk} position={position}>
    <circleGeometry args={[Math.tan(sun.angular_radius_deg * radians) * sceneDistance, 48]} />
    <meshBasicMaterial color="#fff4d9" />
  </mesh>
}

function Starfield() {
  const geometry = useMemo(() => {
    const points = Array.from({ length: 500 }, (_, i) => direction(i * 137.50776, Math.asin(-1 + (i + 0.5) / 250) / radians).multiplyScalar(170_000))
    return new BufferGeometry().setFromPoints(points)
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <points geometry={geometry}><pointsMaterial color={new Color('#bfcde8')} size={138} sizeAttenuation /></points>
}

function SurfaceCamera({ look, observerHeight }: { look: Look; observerHeight: number }) {
  const target = useRef(direction(look.az, look.elevation))
  useFrame(({ camera }, delta) => {
    camera.position.set(0, observerHeight, 0)
    const desired = direction(look.az, look.elevation)
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.current.lerp(desired, smooth ? 1 - Math.exp(-Math.min(delta, 0.1) * 13) : 1).normalize()
    camera.lookAt(target.current.clone().add(camera.position))
  })
  return null
}

export default function SurfaceScene({ mesh, sample, look, low, observerHeight }: {
  mesh: SurfaceMesh; sample: Sample; look: Look; low: boolean; observerHeight: number
}) {
  const sun = direction(sample.sun.azimuth_deg, sample.sun.elevation_deg)
  const lit = sample.sun.terrain_state === 'full' || sample.sun.terrain_state === 'center_visible' || sample.sun.terrain_state === 'partial'
  return <Canvas dpr={low ? 1 : [1, 1.5]} shadows={!low} camera={{ fov: 48, near: 0.25, far: 200000 }}
    fallback={<p>WebGL is unavailable. Switch to the 2D panorama.</p>}>
    <color attach="background" args={['#010207']} />
    <SurfaceCamera look={look} observerHeight={observerHeight} />
    <Starfield />
    <ambientLight intensity={0.055} />
    <directionalLight position={sun.clone().multiplyScalar(20_000)} intensity={lit ? 3 : 0} castShadow={!low}
      shadow-camera-left={-2200} shadow-camera-right={2200} shadow-camera-top={2200} shadow-camera-bottom={-2200}
      shadow-camera-far={45000} shadow-mapSize={[1024, 1024]} shadow-normalBias={3} />
    <LunarGround mesh={mesh} />
    <SolarDisk sun={sample.sun} />
    <Suspense fallback={null}><Earth sample={sample} /></Suspense>
  </Canvas>
}
