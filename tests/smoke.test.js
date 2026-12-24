import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

async function waitForServer(port) {
  for (let i = 0; i < 30; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/products`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Server on port ${port} did not start`);
}

test("storefront starts and serves products", async () => {
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT:"3210" },
    stdio:"ignore"
  });
  try {
    await waitForServer(3210);
    const response = await fetch("http://127.0.0.1:3210/api/products?lang=tj");
    assert.equal(response.status, 200);
    const products = await response.json();
    assert.ok(Array.isArray(products));
    assert.ok(products.length > 0);
  } finally {
    child.kill();
  }
});

test("customer can register, login, and create an order", async () => {
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT:"3211" },
    stdio:"ignore"
  });
  try {
    await waitForServer(3211);
    const phone = `20${String(Date.now()).slice(-7)}`;
    const registration = { name:"Test Customer", phone, password:"SecurePass123" };
    const registerResponse = await fetch("http://127.0.0.1:3211/api/auth/customer/register", {
      method:"POST",
      headers:{ "Content-Type":"application/json" },
      body:JSON.stringify(registration)
    });
    assert.equal(registerResponse.status, 201);

    const duplicateResponse = await fetch("http://127.0.0.1:3211/api/auth/customer/register", {
      method:"POST",
      headers:{ "Content-Type":"application/json" },
      body:JSON.stringify(registration)
    });
    assert.equal(duplicateResponse.status, 409);

    const loginResponse = await fetch("http://127.0.0.1:3211/api/auth/customer/login", {
      method:"POST",
      headers:{ "Content-Type":"application/json" },
      body:JSON.stringify({ phone, password:"SecurePass123" })
    });
    assert.equal(loginResponse.status, 200);
    const loggedIn = await loginResponse.json();

    const orderResponse = await fetch("http://127.0.0.1:3211/api/orders", {
      method:"POST",
      headers:{ "Content-Type":"application/json", Authorization:`Bearer ${loggedIn.token}` },
      body:JSON.stringify({
        customerName:"Test Customer",
        phone,
        regionId:5,
        city:"Dushanbe",
        street:"Test Street",
        items:[{ id:1, quantity:1 }],
        paymentMethod:"dushanbe_city"
      })
    });
    assert.equal(orderResponse.status, 201);
  } finally {
    child.kill();
  }
});
