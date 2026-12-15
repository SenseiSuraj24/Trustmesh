# TrustMesh CPU B firmware v1 (tile 4). Writes a counter to shared memory, reads it back, reports status changes on the UART.
# s0 = MMIO base (UART at +0, LAST_ERR at +12)   s1 = shared-memory window   s2 = payload   s3 = status (0 unknown, 1 ok, 2 denied)
    li   s0, 0x10000000
    li   s1, 0x20000010
    li   s2, 0xBEEF0001
    li   s3, 0
loop:
    sw   s2, 0(s1)
    lw   t0, 12(s0)
    bnez t0, denied
    lw   t1, 0(s1)
    lw   t0, 12(s0)
    bnez t0, denied
    bne  t1, s2, mismatch
    li   t2, 1
    beq  s3, t2, next
    li   s3, 1
    print "T4 OK\n"
    j    next
denied:
    li   t2, 2
    beq  s3, t2, next
    li   s3, 2
    print "T4 DENIED\n"
    j    next
mismatch:
    print "T4 BAD\n"
next:
    li   t3, 250
dly:
    addi t3, t3, -1
    bnez t3, dly
    addi s2, s2, 1
    j    loop
