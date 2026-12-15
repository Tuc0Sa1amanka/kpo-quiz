import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, signToken, verifyToken, requireAuth } from "../src/auth.js";

test("пароль хешируется и проверяется", async()=>{const hash=await hashPassword("secret123");assert.notEqual(hash,"secret123");assert.equal(await verifyPassword("secret123",hash),true);assert.equal(await verifyPassword("wrong",hash),false);});
test("JWT содержит основные данные пользователя",()=>{const token=signToken({id:"user-1",email:"test@example.com",role:"ORGANIZER"});const p=verifyToken(token);assert.equal(p.id,"user-1");assert.equal(p.email,"test@example.com");assert.equal(p.role,"ORGANIZER");});
test("verifyToken возвращает null для некорректного токена",()=>{assert.equal(verifyToken("not-a-token"),null);assert.equal(verifyToken(""),null);});
function resMock(){return {statusCode:null,body:null,status(c){this.statusCode=c;return this;},json(b){this.body=b;return this;}};}
test("requireAuth возвращает 401 без Bearer-токена",()=>{const res=resMock();let next=false;requireAuth()({headers:{}},res,()=>next=true);assert.equal(res.statusCode,401);assert.equal(next,false);});
test("requireAuth возвращает 401 для невалидного токена",()=>{const res=resMock();requireAuth()({headers:{authorization:"Bearer invalid"}},res,()=>{});assert.equal(res.statusCode,401);});
test("requireAuth запрещает неподходящую роль",()=>{const token=signToken({id:"u1",email:"a@b.com",role:"PARTICIPANT"});const res=resMock();requireAuth("ORGANIZER")({headers:{authorization:`Bearer ${token}`}},res,()=>{});assert.equal(res.statusCode,403);});
test("requireAuth записывает пользователя в req.user и вызывает next",()=>{const token=signToken({id:"u1",email:"a@b.com",role:"ORGANIZER"});const req={headers:{authorization:`Bearer ${token}`}};const res=resMock();let next=false;requireAuth("ORGANIZER")(req,res,()=>next=true);assert.equal(next,true);assert.equal(req.user.id,"u1");assert.equal(req.user.role,"ORGANIZER");});

test("hashPassword создаёт разные salted-хеши для одного пароля", async () => {
  const firstHash = await hashPassword("same-password");
  const secondHash = await hashPassword("same-password");
  assert.notEqual(firstHash, secondHash);
  assert.equal(await verifyPassword("same-password", firstHash), true);
  assert.equal(await verifyPassword("same-password", secondHash), true);
});

test("JWT не включает пароль и другие поля пользователя", () => {
  const token = signToken({
    id: "user-2",
    email: "user@example.com",
    role: "PARTICIPANT",
    passwordHash: "must-not-be-in-token",
    displayName: "Private name",
  });
  const payload = verifyToken(token);
  assert.deepEqual(
    { id: payload.id, email: payload.email, role: payload.role },
    { id: "user-2", email: "user@example.com", role: "PARTICIPANT" },
  );
  assert.equal("passwordHash" in payload, false);
  assert.equal("displayName" in payload, false);
});

test("verifyToken возвращает null для изменённого токена", () => {
  const token = signToken({ id: "u1", email: "u@example.com", role: "PARTICIPANT" });
  const tampered = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;
  assert.equal(verifyToken(tampered), null);
});
