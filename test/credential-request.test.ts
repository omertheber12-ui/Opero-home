import { describe, expect, it } from "vitest"
import { credentialForMissing, parseCredentialDraft } from "../src/vault/credential-request.js"

describe("credential request", () => {
  it("reads the planner's draft and defaults to username and password", () => {
    expect(
      parseCredentialDraft({ site: "Har HaBituach", domain: "harb.cma.gov.il", purpose: "Read your policies", portal: "Personal area" }),
    ).toEqual({
      site: "Har HaBituach",
      domain: "harb.cma.gov.il",
      portal: "Personal area",
      purpose: "Read your policies",
      fields: [
        { label: "Username", secret: false },
        { label: "Password", secret: true },
      ],
    })
  })

  it("refuses a draft without a purpose", () => {
    expect(parseCredentialDraft({ site: "X", domain: "x.com", purpose: " " })).toBeNull()
  })

  it("keeps the planner's fields, up to eight", () => {
    const draft = parseCredentialDraft({
      site: "Har HaBituach",
      domain: "harb.cma.gov.il",
      purpose: "Read your policies",
      fields: [{ label: "ID number", secret: false }, { label: "Date issued", secret: false }, { label: "", secret: true }],
    })
    expect(draft?.fields).toEqual([
      { label: "ID number", secret: false },
      { label: "Date issued", secret: false },
    ])
  })

  it("builds a one-field request when the vault lacks a detail", () => {
    const request = credentialForMissing("Password", "https://portal.example.com/login", "Check my insurance")
    expect(request.domain).toBe("portal.example.com")
    expect(request.purpose).toBe("Check my insurance")
    expect(request.fields).toEqual([{ label: "Password", secret: true }])
    expect(request.id).toMatch(/^cr-/)
  })
})