'use client'
import { MEMBERSHIP_ENABLED } from '@/supabase/functions/_shared/membership'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'


import { useEffect, useState } from 'react'
import { Box } from '@mui/material'
import MemberBrandPlus from '@/app/components/MemberBrandPlus'

interface BrandLogoProps {
    isMobile: boolean
    onClick: () => void
    shouldAnimate: boolean
    activeMember?: boolean
    overlay?: boolean
}

export default function BrandLogo({ isMobile, onClick, shouldAnimate, overlay = false, activeMember = false }: BrandLogoProps) {
 activeMember=MEMBERSHIP_ENABLED&&activeMember
 const {t:awmT}=useWebsiteLocale()

    /* Gate the entrance animation on post-hydration state: server and first
       client render must produce identical markup or hydration fails (which
       cascades into the image rows never revealing). */
    const [runEntrance, setRunEntrance] = useState(false)
    useEffect(() => {
        if (!shouldAnimate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
        const frame = requestAnimationFrame(() => setRunEntrance(true))
        return () => cancelAnimationFrame(frame)
    }, [shouldAnimate])

    return (
        <Box
            component="button"
            dir="ltr"
            type="button"
            onClick={onClick}
            aria-label={activeMember ? awmT("ArabicWithM Plus home") : awmT("ArabicWithM home")}
            sx={{
                m: 0,
                p: 0,
                border: 0,
                bgcolor: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: { xs: 0.45, md: 0.75 },
                cursor: 'pointer',
                py: 0.5,
                minWidth: 0,
                minHeight: 44,
                color: 'inherit',
                '&:focus-visible': {
                    outline: '2px solid var(--awm-gold-light)',
                    outlineOffset: 4,
                    borderRadius: '6px',
                },
            }}
        >
            <Box
                component="img"
                src="/homepage/awm-logo.png"
                alt=""
                aria-hidden="true"
                sx={{ flexShrink: 0, height: isMobile ? 26 : 38, width: 'auto', objectFit: 'contain' }}
            />
            <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center', minWidth: 0, height: isMobile ? 26 : 38 }}>
                <Box
                    component="span"
                    className={runEntrance ? 'awm-logo-entrance' : undefined}
                    style={{
                        ['--awm-logo-rise-from' as string]: isMobile ? '6px' : '7px',
                        ['--awm-logo-rise-to' as string]: isMobile ? '1px' : '2px',
                        display: 'flex',
                        alignItems: 'center',
                        height: '100%',
                        position: 'relative',
                        fontFamily: 'var(--font-decorative)',
                        fontSize: isMobile ? 'clamp(.88rem, 4.4vw, 1.28rem)' : '1.72rem',
                        fontWeight: 400,
                        color: overlay ? '#fff' : 'var(--awm-bark)',
                        textShadow: overlay ? '0 1px 8px rgba(0,0,0,0.48)' : 'none',
                        letterSpacing: '-0.025em',
                        lineHeight: 1,
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                    }}
                >
                    ArabicWithM{activeMember && <MemberBrandPlus />}
                </Box>
            </Box>
        </Box>
    )
}
