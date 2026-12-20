import os,pty,re,select,subprocess,time
pid,fd=pty.fork()
if pid==0:
    os.environ["OPENCODE_GO_API_KEY"]="mock-never-sent"
    os.execvp("node",["node","src/cli.ts","--interactive","--provider","opencode-go","--model","test","--credential","keychain"])
def wait(target):
    data=b""
    end=time.monotonic()+5
    while time.monotonic()<end and target not in data:
        if select.select([fd],[],[],0.25)[0]:
            try:data+=os.read(fd,4096)
            except OSError:break
    assert target in data,repr(data)
    return data
wait(b"::end")
os.write(fd,"テストの下書き。修正しない。\n::end\nsend\n".encode())
buf=wait("送信していません".encode())
_,s=os.waitpid(pid,0)
assert os.waitstatus_to_exitcode(s)==1
print("PTY cancel OK: old send word does not authorize; no network")
