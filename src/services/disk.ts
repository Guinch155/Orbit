/** Disque plein (Windows « os error 112 », Linux/Android ENOSPC) ? */
export const isDiskFull = (msg: string) => /os error (112|28)\b|ENOSPC|No space left|insuffisant sur le disque|not enough space/i.test(msg);
