# TrustMesh CPU A firmware v1 (tile 1). Writes a counter to shared memory, reads it back, reports status changes on the UART.
# s0 = MMIO base (UART at +0, LAST_ERR at +12)   s1 = shared-memory window   s2 = payload   s3 = status (0 unknown, 1 ok, 2 denied)
    li   s0, 0x10000000
    li   s1, 0x20000000
    li   s2, 0xC0DE0001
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
    print "T1 OK\n"
    j    next
denied:
    li   t2, 2
    beq  s3, t2, next
    li   s3, 2
    print "T1 DENIED\n"
    j    next
mismatch:
    print "T1 BAD\n"
next:
    li   t3, 250
dly:
    addi t3, t3, -1
    bnez t3, dly
    addi s2, s2, 1
    j    loop
