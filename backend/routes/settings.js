const express = require('express')
const router = express.Router()
const { getUserSettings, updateUserSettings, changeUserEmail } = require('../database/db')
const { getSession } = require('./signin')

function requireSession(req, res) {
    const session = getSession(req)
    if (!session) {
        res.status(401).send({ message: '로그인이 필요합니다.' })
        return null
    }
    return session
}

router.get('/', async (req, res, next) => {
    const session = requireSession(req, res)
    if (!session) return

    try {
        const [user] = await getUserSettings(session.userId)
        if (!user) {
            res.status(401).send({ message: '로그인 사용자를 확인할 수 없습니다.' })
            return
        }
        res.send(user)
    } catch (error) {
        next(error)
    }
})

router.patch('/', async (req, res, next) => {
    const session = requireSession(req, res)
    if (!session) return

    const updates = {}
    const body = req.body || {}

    if (Object.hasOwn(body, 'user_text_id')) {
        const userTextId = typeof body.user_text_id === 'string' ? body.user_text_id.trim() : ''
        if (!/^[A-Za-z0-9_]{1,20}$/.test(userTextId)) {
            res.status(400).send({ message: '아이디는 1자 이상 20자 이하이며, 영문자·숫자·밑줄(_)만 사용할 수 있습니다.' })
            return
        }
        updates.user_text_id = userTextId
    }

    if (Object.hasOwn(body, 'nickname')) {
        const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : ''
        if (!nickname || Array.from(nickname).length > 20) {
            res.status(400).send({ message: '닉네임은 1자 이상 20자 이하로 입력해주세요.' })
            return
        }
        updates.nickname = nickname
    }

    if (Object.hasOwn(body, 'dark_mode')) {
        if (typeof body.dark_mode !== 'boolean') {
            res.status(400).send({ message: '화면 모드 값이 올바르지 않습니다.' })
            return
        }
        updates.dark_mode = body.dark_mode
    }

    if (Object.hasOwn(body, 'theme_color')) {
        if (!Number.isInteger(body.theme_color) || body.theme_color < 0 || body.theme_color > 4) {
            res.status(400).send({ message: '강조 색상 값이 올바르지 않습니다.' })
            return
        }
        updates.theme_color = body.theme_color
    }

    if (!Object.keys(updates).length) {
        res.status(400).send({ message: '변경할 설정을 입력해주세요.' })
        return
    }

    try {
        const result = await updateUserSettings(session.userId, updates)
        if (result.conflict === 'user_text_id') {
            res.status(409).send({ message: '이미 사용 중인 아이디입니다.' })
            return
        }
        const user = result.user
        if (!user) {
            res.status(401).send({ message: '로그인 사용자를 확인할 수 없습니다.' })
            return
        }
        res.send(user)
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).send({ message: '이미 사용 중인 아이디입니다.' })
            return
        }
        next(error)
    }
})

router.patch('/email', async (req, res, next) => {
    const session = requireSession(req, res)
    if (!session) return

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).send({ message: '올바른 이메일 주소를 입력해주세요.' })
        return
    }
    if (session.verifiedEmail !== email) {
        res.status(400).send({ message: '변경할 이메일 인증을 먼저 완료해주세요.' })
        return
    }

    try {
        const changed = await changeUserEmail(session.userId, email)
        if (!changed) {
            delete session.verifiedEmail
            res.status(409).send({ message: '이미 사용 중인 이메일입니다.' })
            return
        }
        delete session.verifiedEmail
        await new Promise((resolve, reject) => {
            session.save((error) => error ? reject(error) : resolve())
        })
        res.send({ email })
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).send({ message: '이미 사용 중인 이메일입니다.' })
            return
        }
        next(error)
    }
})

module.exports = router
