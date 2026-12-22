const express = require('express')
const router = express.Router()
const { query, execute } = require('../database/connectDB')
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
        const [user] = await query(
            'SELECT user_text_id, email, nickname, dark_mode, theme_color, default_subject_id FROM users WHERE id = ?',
            [session.userId],
        )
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

    const updates = []
    const values = []
    const body = req.body || {}

    if (Object.hasOwn(body, 'nickname')) {
        const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : ''
        if (!nickname || Array.from(nickname).length > 20) {
            res.status(400).send({ message: '닉네임은 1자 이상 20자 이하로 입력해주세요.' })
            return
        }
        updates.push('nickname = ?')
        values.push(nickname)
    }

    if (Object.hasOwn(body, 'dark_mode')) {
        if (typeof body.dark_mode !== 'boolean') {
            res.status(400).send({ message: '화면 모드 값이 올바르지 않습니다.' })
            return
        }
        updates.push('dark_mode = ?')
        values.push(body.dark_mode)
    }

    if (Object.hasOwn(body, 'theme_color')) {
        if (!Number.isInteger(body.theme_color) || body.theme_color < 0 || body.theme_color > 4) {
            res.status(400).send({ message: '강조 색상 값이 올바르지 않습니다.' })
            return
        }
        updates.push('theme_color = ?')
        values.push(body.theme_color)
    }

    if (Object.hasOwn(body, 'default_subject_id')) {
        if (body.default_subject_id !== null
            && (!Number.isInteger(body.default_subject_id) || body.default_subject_id < 1)) {
            res.status(400).send({ message: '기본 과목을 확인해주세요.' })
            return
        }
        if (body.default_subject_id !== null) {
            const [subjects] = await query(
                'SELECT id FROM user_subjects WHERE id = ? AND user_num_id = ?',
                [body.default_subject_id, session.userId],
            )
            if (!subjects.length) {
                res.status(400).send({ message: '선택한 과목을 찾을 수 없습니다.' })
                return
            }
        }
        updates.push('default_subject_id = ?')
        values.push(body.default_subject_id)
    }

    if (!updates.length) {
        res.status(400).send({ message: '변경할 설정을 입력해주세요.' })
        return
    }

    try {
        values.push(session.userId)
        await execute(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, values)
        const [user] = await query(
            'SELECT user_text_id, email, nickname, dark_mode, theme_color, default_subject_id FROM users WHERE id = ?',
            [session.userId],
        )
        if (!user) {
            res.status(401).send({ message: '로그인 사용자를 확인할 수 없습니다.' })
            return
        }
        res.send(user)
    } catch (error) {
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
        const existingUsers = await query(
            'SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1',
            [email, session.userId],
        )
        if (existingUsers.length) {
            delete session.verifiedEmail
            res.status(409).send({ message: '이미 사용 중인 이메일입니다.' })
            return
        }

        await execute('UPDATE users SET email = ? WHERE id = ?', [email, session.userId])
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
