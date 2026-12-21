// 서버에서 받은 초를 시·분·초로 표시합니다. 24시간을 넘는 누적 시간도 일 단위로 잘리지 않습니다.
export function formatStudyTime(value) {
  // 비정상 입력과 음수는 0초로 표시해 화면에 NaN이 나오지 않도록 합니다.
  const seconds = Math.max(0, Math.floor(Number(value) || 0))
  const hours = Math.floor(seconds / 3600) // 누적 시간의 전체 시간 수입니다.
  const minutes = Math.floor((seconds % 3600) / 60) // 시간으로 환산하고 남은 분입니다.
  const remainder = seconds % 60 // 분으로 환산하고 남은 초입니다.
  return `${hours.toLocaleString('ko-KR')}시간 ${minutes}분 ${remainder}초`
}
