/**
 * The camera reading QR codes: also in a count. Loft's own, since Nox has
 * nothing that looks through a camera.
 *
 * Other areas import it from here and by these props, so both stay as they are.
 *
 * @module
 */

import { Alert } from '@lesomnus/nox'
import jsQR from 'jsqr'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import styles from './camera.module.css'

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }

/** Why no camera opened, in words: the browser's own are English and its error's name. */
function refused(e: unknown): string {
	const name = e instanceof DOMException ? e.name : ''
	if (name === 'NotFoundError') return '이 기기에서 카메라를 찾지 못했습니다. 코드를 직접 입력하세요.'
	if (name === 'NotAllowedError') return '카메라를 쓰는 것이 막혀 있습니다. 브라우저의 사이트 설정에서 허용하거나 코드를 직접 입력하세요.'
	return `카메라를 열 수 없습니다: ${String(e)}. 휴대폰에서는 https 주소나 localhost에서만 카메라를 쓸 수 있습니다.`
}

/**
 * The browser's own BarcodeDetector where there is one, and a decoder in
 * script where there is not.
 */
export function Camera(props: { onCode: (v: string) => void }): ReactNode {
	const video = useRef<HTMLVideoElement>(null)
	const [err, setErr] = useState('')
	const last = useRef({ v: '', at: 0 })
	// Kept in a ref so that a parent drawing again does not restart the camera.
	const onCode = useRef(props.onCode)
	onCode.current = props.onCode

	useEffect(() => {
		let stream: MediaStream | undefined
		let stop = false
		const canvas = document.createElement('canvas')
		const ctx = canvas.getContext('2d', { willReadFrequently: true })
		const Own = (window as { BarcodeDetector?: new (opts: { formats: string[] }) => Detector }).BarcodeDetector
		const detector = Own === undefined ? undefined : new Own({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13'] })

		const seen = (v: string) => {
			const now = Date.now()
			if (stop || (v === last.current.v && now - last.current.at < 2500)) return
			last.current = { v, at: now }
			navigator.vibrate?.(60)
			onCode.current(v)
		}

		const tick = async () => {
			if (stop) return
			const el = video.current
			if (el !== null && el.readyState >= 2) {
				try {
					if (detector !== undefined) {
						const [found] = await detector.detect(el)
						if (found !== undefined) seen(String(found.rawValue))
					} else if (ctx !== null) {
						canvas.width = el.videoWidth
						canvas.height = el.videoHeight
						ctx.drawImage(el, 0, 0)
						const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
						const q = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
						if (q !== null) seen(q.data)
					}
				} catch {
					// A frame that could not be read; the next one may.
				}
			}
			setTimeout(() => void tick(), 200)
		}

		if (navigator.mediaDevices === undefined) setErr('이 브라우저는 카메라를 쓸 수 없습니다. 코드를 직접 입력하세요.')
		else
			navigator.mediaDevices
				.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
				.then((s) => {
					// Let go of while it was being asked for: nothing would turn it off.
					if (stop) return s.getTracks().forEach((t) => t.stop())
					stream = s
					if (video.current !== null) {
						video.current.srcObject = s
						video.current.play().catch(() => {})
					}
					void tick()
				})
				.catch((e: unknown) => {
					if (!stop) setErr(refused(e))
				})

		return () => {
			stop = true
			stream?.getTracks().forEach((t) => t.stop())
		}
	}, [])

	if (err !== '') return <Alert tone="warning">{err}</Alert>
	return <video ref={video} className={styles.video} aria-label="카메라" playsInline muted />
}
