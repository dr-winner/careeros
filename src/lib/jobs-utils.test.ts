import { describe, expect, it, vi } from "vitest";
import {
  dedupeJobsByTitleAndCompany,
  detectSeniority,
  filterJobs,
  getCountry,
  getWorkMode,
  interleaveHomeAndRemote,
  paginateJobs,
  parseSalary,
  quickMatchScore,
  roleRelevanceBoost,
  jobsListHref,
  jobAlertHref,
  jobApplicationHref,
  jobMatchesAlertScope,
  normalizeJobDate,
  asPlainText,
  asFiniteNumber,
  decodeHtmlEntities,
  coerceFeedJob,
  emptyBrowseRoleHint,
  emptyBrowseNoOverlapCopy,
  type FilterableJob,
} from "./jobs-utils";

describe("jobs-utils", () => {
  describe("detectSeniority", () => {
    it("returns Entry-Level for junior-like roles", () => {
      expect(detectSeniority("Junior Frontend Developer")).toBe("Entry-Level");
      expect(detectSeniority("Graduate Software Engineer")).toBe("Entry-Level");
      expect(detectSeniority("Marketing Intern")).toBe("Entry-Level");
    });

    it("returns Senior for senior and leadership roles", () => {
      expect(detectSeniority("Senior Backend Engineer")).toBe("Senior");
      expect(detectSeniority("Lead Product Designer")).toBe("Senior");
      expect(detectSeniority("Engineering Manager")).toBe("Senior");
      expect(detectSeniority("Chief Technology Officer")).toBe("Senior");
    });

    it("defaults to Mid-Level when no keyword matches", () => {
      expect(detectSeniority("Software Developer")).toBe("Mid-Level");
    });
  });

  describe("getWorkMode", () => {
    it("returns Remote when explicitly remote", () => {
      expect(getWorkMode(true, "full-time")).toBe("Remote");
      expect(getWorkMode(false, "remote")).toBe("Remote");
    });

    it("maps contract, part-time, hybrid, and on-site values", () => {
      expect(getWorkMode(false, "contract")).toBe("Contract");
      expect(getWorkMode(false, "part-time")).toBe("Part-time");
      expect(getWorkMode(false, "hybrid")).toBe("Hybrid");
      expect(getWorkMode(false, "on-site")).toBe("On-site");
      expect(getWorkMode(false, "onsite")).toBe("On-site");
    });

    it("defaults to Full-time", () => {
      expect(getWorkMode(false, "permanent")).toBe("Full-time");
      expect(getWorkMode()).toBe("Full-time");
    });
  });

  describe("parseSalary", () => {
    it("returns an empty object when no salary is provided", () => {
      expect(parseSalary()).toEqual({});
      expect(parseSalary("")).toEqual({});
    });

    it("parses salary ranges with thousands shorthand", () => {
      expect(parseSalary("50k - 80k")).toEqual({ min: 50000, max: 80000 });
    });

    it("parses salary values with millions shorthand", () => {
      expect(parseSalary("1.5m - 2m")).toEqual({ min: 1500000, max: 2000000 });
    });

    it("parses a single value", () => {
      expect(parseSalary("120000")).toEqual({ min: 120000 });
    });
  });

  describe("getCountry", () => {
    it("detects African locations", () => {
      expect(getCountry("rise", "Accra, Ghana")).toBe("GH");
      expect(getCountry("rise", "Lagos, Nigeria")).toBe("NG");
      expect(getCountry("rise", "Cape Town, South Africa")).toBe("ZA");
      expect(getCountry("rise", "Nairobi, Kenya")).toBe("KE");
    });

    it("detects North American locations", () => {
      expect(getCountry("adzuna", "Toronto, Canada")).toBe("CA");
      expect(getCountry("adzuna", "Vancouver")).toBe("CA");
      expect(getCountry("adzuna", "New York, United States")).toBe("US");
      expect(getCountry("adzuna", "San Francisco, CA")).toBe("US");
    });

    it("detects European and APAC locations", () => {
      expect(getCountry("adzuna", "London, United Kingdom")).toBe("GB");
      expect(getCountry("adzuna", "Sydney, Australia")).toBe("AU");
      expect(getCountry("adzuna", "Bangalore, India")).toBe("IN");
      expect(getCountry("adzuna", "Berlin, Germany")).toBe("DE");
      expect(getCountry("arbeitnow", "Amsterdam")).toBe("EU");
    });

    it("detects region fallbacks from source", () => {
      expect(getCountry("remotive", "Remote")).toBe("GLOBAL");
      expect(getCountry("remoteok", "Worldwide")).toBe("GLOBAL");
      expect(getCountry("themuse", "New York")).toBe("US");
    });

    it("falls back to GLOBAL when no rule matches", () => {
      expect(getCountry("unknown", "Unknownville")).toBe("GLOBAL");
    });

    it("maps the cities that were leaking into Ghana as GLOBAL", () => {
      expect(getCountry("adzuna", "Hyderabad, Telangana")).toBe("IN");
      expect(getCountry("adzuna", "Chennai, Tamil Nadu")).toBe("IN");
      expect(getCountry("adzuna", "Noida, Ghaziabad")).toBe("IN");
      expect(getCountry("adzuna", "Ahmedabad, Gujarat")).toBe("IN");
      expect(getCountry("adzuna", "West Coast, Western Cape")).toBe("ZA");
      expect(getCountry("adzuna", "Ekurhuleni, Gauteng")).toBe("ZA");
      expect(getCountry("adzuna", "Paarl, South Africa")).toBe("ZA");
      expect(getCountry("adzuna", "West Kelowna, Central Okanagan")).toBe("CA");
      expect(getCountry("adzuna", "Kenwick, Gosnells Area")).toBe("AU");
      expect(getCountry("adzuna", "Longmont, Boulder County")).toBe("US");
    });

    it("does not classify Indiana as India", () => {
      expect(getCountry("adzuna", "Indianapolis, IN")).not.toBe("IN");
    });

    it("does not treat Africa, PA as Africa or Ghana", () => {
      expect(getCountry("adzuna", "Africa, PA")).toBe("US");
      expect(getCountry("", "Mexico")).toBe("MX");
      expect(getCountry("", "EMEA")).toBe("EU");
      expect(getCountry("", "UK")).toBe("GB");
      expect(getCountry("", "Bangkok")).toBe("TH");
      expect(getCountry("", "Spain")).toBe("ES");
      expect(getCountry("", "Brazil")).toBe("BR");
      expect(getCountry("", "Poland")).toBe("PL");
      expect(getCountry("", "Türkiye")).toBe("TR");
      expect(getCountry("", "APAC")).toBe("APAC");
    });
  });

  describe("filterJobs", () => {
    const jobs: FilterableJob[] = [
      {
        title: "Frontend Developer",
        companyName: "Acme",
        location: "Accra, Ghana",
        country: "AFRICA",
        workMode: "Remote",
        seniorityLevel: "Entry-Level",
      },
      {
        title: "Backend Engineer",
        companyName: "Beta",
        location: "Nairobi, Kenya",
        country: "AFRICA",
        workMode: "Contract",
        seniorityLevel: "Senior",
      },
      {
        title: "Product Designer",
        companyName: "Gamma",
        location: "Berlin, Germany",
        country: "EU",
        workMode: "Hybrid",
        seniorityLevel: "Mid-Level",
      },
    ];

    it("filters by search term", () => {
      expect(filterJobs(jobs, { search: "frontend" })).toEqual([jobs[0]]);
      expect(filterJobs(jobs, { search: "beta" })).toEqual([jobs[1]]);
    });

    it("filters by location and country", () => {
      expect(filterJobs(jobs, { location: "ghana" })).toEqual([jobs[0]]);
      expect(filterJobs(jobs, { location: "eu" })).toEqual([jobs[2]]);
    });

    it("filters by seniority", () => {
      expect(filterJobs(jobs, { seniority: "Senior" })).toEqual([jobs[1]]);
    });

    it("filters by work mode", () => {
      expect(filterJobs(jobs, { workMode: "Remote" })).toEqual([jobs[0]]);
      expect(filterJobs(jobs, { workMode: "Contract" })).toEqual([jobs[1]]);
      expect(filterJobs(jobs, { workMode: "Hybrid" })).toEqual([jobs[2]]);
    });

    it("matches Cloud Security to related titles, not security guards", () => {
      const cloud: FilterableJob = {
        title: "Cloud Engineer",
        companyName: "Andela",
        location: "Remote",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      };
      const itSec: FilterableJob = {
        title: "IT Security Officer",
        companyName: "GCB",
        location: "Accra, Ghana",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Mid-Level",
      };
      const guard: FilterableJob = {
        title: "Security Guard",
        companyName: "G4S",
        location: "Accra, Ghana",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Entry-Level",
      };
      const sales: FilterableJob = {
        title: "Sales Executive",
        companyName: "MTN",
        location: "Accra, Ghana",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Entry-Level",
      };
      const matched = filterJobs([cloud, itSec, guard, sales], { search: "Cloud Security" });
      expect(matched).toEqual([cloud, itSec]);
    });

    it("treats Ghana as local plus unpinned worldwide remote, not Accra-only", () => {
      const accra: FilterableJob = {
        title: "Frontend Developer",
        companyName: "Hubtel",
        location: "Accra, Ghana",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Mid-Level",
      };
      const remoteCloud: FilterableJob = {
        title: "Cloud Security Engineer",
        companyName: "Remote Co",
        location: "Worldwide",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Senior",
      };
      const nycOnsite: FilterableJob = {
        title: "Staff Engineer",
        companyName: "US Bank",
        location: "New York, NY",
        country: "US",
        workMode: "On-site",
        seniorityLevel: "Senior",
      };
      const matched = filterJobs([accra, remoteCloud, nycOnsite], { country: "GH" });
      expect(matched).toEqual([accra, remoteCloud]);
    });

    it("does not treat foreign offices or geocode holes as Ghana", () => {
      const accra: FilterableJob = {
        title: "Programs Manager",
        companyName: "NGO",
        location: "Accra & Tema Region",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Senior",
      };
      const hyderabad: FilterableJob = {
        title: "Cloud Security",
        companyName: "QualiZeal",
        location: "Hyderabad, Telangana",
        country: "GLOBAL",
        workMode: "Full-time",
        seniorityLevel: "Mid-Level",
      };
      const westernCape: FilterableJob = {
        title: "Responsible Welding Coordinator",
        companyName: "NDC",
        location: "West Coast, Western Cape",
        country: "GLOBAL",
        workMode: "Full-time",
        seniorityLevel: "Mid-Level",
      };
      const uber: FilterableJob = {
        title: "Deliver with Uber Eats",
        companyName: "Uber eats",
        location: "West Kelowna, Central Okanagan",
        country: "GLOBAL",
        workMode: "Part-time",
        seniorityLevel: "Mid-Level",
      };
      const usRemotePinned: FilterableJob = {
        title: "Cloud Security Engineer",
        companyName: "ManTech",
        location: "Herndon, Fairfax County",
        country: "US",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      };
      const unmappedTown: FilterableJob = {
        title: "Garage Door Technician",
        companyName: "Creative Door",
        location: "Fort McMurray, Fort McMurray region",
        country: "GLOBAL",
        workMode: "Full-time",
        seniorityLevel: "Mid-Level",
      };
      const worldwideRemote: FilterableJob = {
        title: "Backend Engineer",
        companyName: "RemoteOK Co",
        location: "Remote",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      };
      const matched = filterJobs(
        [accra, hyderabad, westernCape, uber, usRemotePinned, unmappedTown, worldwideRemote],
        { country: "GH" },
      );
      expect(matched.map((j) => j.title)).toEqual([
        "Programs Manager",
        "Backend Engineer",
      ]);
    });

    it("does not treat Africa, PA, Mexico, EMEA, or UK remotes as Ghana", () => {
      const accra: FilterableJob = {
        title: "Programs Manager",
        companyName: "NGO",
        location: "Accra & Tema Region",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Senior",
      };
      const africaPa: FilterableJob = {
        title: "Junior Data Analyst",
        companyName: "Hirehangar",
        location: "Africa, PA",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Entry-Level",
      };
      const mexico: FilterableJob = {
        title: "Senior Full-stack Engineer (Remote - Mexico)",
        companyName: "Truelogic",
        location: "Mexico",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Senior",
      };
      const emea: FilterableJob = {
        title: "Payments Solutions Architect (US or EMEA)",
        companyName: "Testlio",
        location: "EMEA",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      };
      const ukRemote: FilterableJob = {
        title: "Principal Cloud Security Engineer",
        companyName: "LastPass",
        location: "UK",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Senior",
      };
      const worldwide: FilterableJob = {
        title: "Cloud Engineer",
        companyName: "Canonical",
        location: "Anywhere",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      };
      const brazil: FilterableJob = {
        title: "Senior Full-stack Engineer (Remote - Brazil)",
        companyName: "Truelogic",
        location: "Brazil",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Senior",
      };
      const poland: FilterableJob = {
        title: "Junior Customer Service Specialist",
        companyName: "SWAROVSKI",
        location: "Poland",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Entry-Level",
      };
      const turkey: FilterableJob = {
        title: "Apparel - Sourcing Manager (EUR)",
        companyName: "Quince",
        location: "Türkiye",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      };
      const apac: FilterableJob = {
        title: "Developer Relations Engineer",
        companyName: "Canonical",
        location: "APAC",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      };
      const matched = filterJobs(
        [accra, africaPa, mexico, emea, ukRemote, worldwide, brazil, poland, turkey, apac],
        { country: "GH" },
      );
      expect(matched.map((j) => j.title)).toEqual([
        "Programs Manager",
        "Cloud Engineer",
      ]);
    });

    it("drops a Hyderabad office even if it is stored as GH", () => {
      const mistagged: FilterableJob = {
        title: "Cloud Security",
        companyName: "QualiZeal",
        location: "Hyderabad, Telangana",
        country: "GH",
        workMode: "Full-time",
        seniorityLevel: "Mid-Level",
      };
      expect(filterJobs([mistagged], { country: "GH" })).toEqual([]);
    });

    it("Remote / Global keeps remote jobs but drops on-site GLOBAL offices", () => {
      const remote: FilterableJob = {
        title: "Engineer",
        companyName: "A",
        location: "Remote",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      };
      const indiaOffice: FilterableJob = {
        title: "Engineer",
        companyName: "B",
        location: "Hyderabad, Telangana",
        country: "GLOBAL",
        workMode: "Full-time",
        seniorityLevel: "Mid-Level",
      };
      const usRemote: FilterableJob = {
        title: "Engineer",
        companyName: "C",
        location: "New York, NY",
        country: "US",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      };
      const matched = filterJobs([remote, indiaOffice, usRemote], { country: "REMOTE" });
      expect(matched).toEqual([remote, usRemote]);
    });

    it("supports combining filters", () => {
      expect(
        filterJobs(jobs, {
          search: "designer",
          location: "berlin",
          workMode: "Hybrid",
          seniority: "Mid-Level",
        }),
      ).toEqual([jobs[2]]);
    });
  });

  describe("dedupeJobsByTitleAndCompany", () => {
    it("removes duplicate jobs by normalized title and company", () => {
      const jobs: FilterableJob[] = [
        {
          title: "Frontend Developer",
          companyName: "Acme",
          location: "Accra",
          country: "AFRICA",
          workMode: "Remote",
          seniorityLevel: "Entry-Level",
        },
        {
          title: " frontend developer ",
          companyName: " acme ",
          location: "Remote",
          country: "GLOBAL",
          workMode: "Remote",
          seniorityLevel: "Entry-Level",
        },
        {
          title: "Backend Engineer",
          companyName: "Beta",
          location: "Nairobi",
          country: "AFRICA",
          workMode: "Contract",
          seniorityLevel: "Senior",
        },
      ];

      expect(dedupeJobsByTitleAndCompany(jobs)).toEqual([jobs[0], jobs[2]]);
    });
  });

  describe("paginateJobs", () => {
    const jobs = Array.from({ length: 45 }, (_, index) => ({
      id: `job-${index + 1}`,
    }));

    it("returns the correct items and pagination metadata", () => {
      const result = paginateJobs(jobs, 2, 20);

      expect(result.items).toHaveLength(20);
      expect(result.items[0]).toEqual({ id: "job-21" });
      expect(result.items[19]).toEqual({ id: "job-40" });
      expect(result.pagination).toEqual({
        page: 2,
        limit: 20,
        total: 45,
        totalPages: 3,
      });
    });

    it("normalizes invalid page values", () => {
      const result = paginateJobs(jobs, 0, 20);

      expect(result.pagination.page).toBe(1);
      expect(result.items[0]).toEqual({ id: "job-1" });
    });
  });
});

describe("quickMatchScore", () => {
  it("returns 0 with no skills or empty text", () => {
    expect(quickMatchScore([], "React developer needed").score).toBe(0);
    expect(quickMatchScore(["React"], "").score).toBe(0);
  });

  it("scores overlap between skills and job text", () => {
    const r = quickMatchScore(
      ["React", "TypeScript", "Node", "AWS"],
      "We need a React and TypeScript engineer with AWS experience",
    );
    expect(r.matched).toEqual(["react", "typescript", "aws"]);
    expect(r.score).toBe(75);
  });

  it("caps the score below 100 and floors the denominator", () => {
    const one = quickMatchScore(["react"], "react everywhere react");
    expect(one.score).toBeLessThanOrEqual(25); // 1 hit over floor of 4
    const many = quickMatchScore(
      Array.from({ length: 20 }, (_, i) => `skill${i}`),
      Array.from({ length: 20 }, (_, i) => `skill${i}`).join(" "),
    );
    expect(many.score).toBeLessThanOrEqual(95);
  });

  it("dedupes and case-normalizes skills", () => {
    const r = quickMatchScore(["React", "react", "REACT"], "react role");
    expect(r.matched).toHaveLength(1);
  });
});

describe("jobsListHref", () => {
  it("keeps Ghana on an Accra alert", () => {
    expect(jobsListHref({ search: "cloud security engineer", location: "Accra, Ghana" })).toMatch(
      /\/jobs\?search=cloud(\+|%20)security(\+|%20)engineer&country=GH/,
    );
  });
});

describe("roleRelevanceBoost", () => {
  it("scores exact and partial title overlap with the target role", () => {
    expect(roleRelevanceBoost({ title: "Cloud Security Engineer" }, "Cloud Security")).toBe(40);
    expect(roleRelevanceBoost({ title: "Cloud Engineer" }, "Cloud Security")).toBe(15);
    expect(roleRelevanceBoost({ title: "Sales Executive" }, "Cloud Security")).toBe(0);
  });

  it("scores description and requirements below any title hit", () => {
    expect(
      roleRelevanceBoost(
        {
          title: "Staff Platform Engineer",
          description: "Own our AWS IAM, VPC, and cloud security program.",
        },
        "Cloud Security",
      ),
    ).toBe(12);
    expect(
      roleRelevanceBoost(
        {
          title: "DevOps Engineer",
          requirements: "cloud infrastructure, application security, AWS",
        },
        "Cloud Security",
      ),
    ).toBe(8);
    expect(
      roleRelevanceBoost(
        { title: "Cloud Engineer", description: "Focus on cloud security and IAM." },
        "Cloud Security",
      ),
    ).toBe(27);
    expect(roleRelevanceBoost({ title: "Cloud Security Engineer" }, "Cloud Security")).toBe(40);
    expect(
      roleRelevanceBoost({ title: "Cloud Security Engineer" }, "Cloud Security") >
        roleRelevanceBoost(
          { title: "Cloud Engineer", description: "Focus on cloud security and IAM." },
          "Cloud Security",
        ),
    ).toBe(true);
  });

  it("does not promote a single generic body word or a noise title", () => {
    expect(
      roleRelevanceBoost(
        { title: "Sales Executive", description: "We use the cloud for CRM." },
        "Cloud Security",
      ),
    ).toBe(0);
    expect(
      roleRelevanceBoost(
        { title: "Office Assistant", description: "Campus security briefing on Fridays." },
        "Cloud Security",
      ),
    ).toBe(0);
    expect(
      roleRelevanceBoost(
        { title: "Security Guard", description: "cloud security cameras and access control" },
        "Cloud Security",
      ),
    ).toBe(0);
    expect(
      roleRelevanceBoost({ title: "Cloud Kitchen Manager" }, "Cloud Security"),
    ).toBe(0);
  });
});

describe("interleaveHomeAndRemote", () => {
  it("does not bury remote roles under a page of local listings", () => {
    const jobs: FilterableJob[] = [
      {
        title: "Sales 1",
        companyName: "A",
        location: "Accra",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Entry-Level",
      },
      {
        title: "Sales 2",
        companyName: "B",
        location: "Accra",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Entry-Level",
      },
      {
        title: "Cloud Engineer",
        companyName: "C",
        location: "Remote",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      },
      {
        title: "Backend Engineer",
        companyName: "D",
        location: "Remote",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      },
    ];
    const ordered = interleaveHomeAndRemote(jobs, "GH").map((j) => j.title);
    expect(ordered).toEqual(["Sales 1", "Cloud Engineer", "Backend Engineer", "Sales 2"]);
  });

  it("puts Cloud Security remotes above unrelated Ghana titles, then mixes locals", () => {
    const jobs: FilterableJob[] = [
      {
        title: "Sales Executive",
        companyName: "A",
        location: "Accra",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Entry-Level",
      },
      {
        title: "Endpoint Engineer",
        companyName: "B",
        location: "Kumasi",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Mid-Level",
      },
      {
        title: "ALX Data Scientist",
        companyName: "ALX",
        location: "Accra",
        country: "GH",
        workMode: "On-site",
        seniorityLevel: "Mid-Level",
      },
      {
        title: "Apparel Sourcing Manager",
        companyName: "Quince",
        location: "Remote",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
      },
      {
        title: "Staff Platform Engineer",
        companyName: "Remote Co",
        location: "Worldwide",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Senior",
        description: "You will own cloud security, IAM, and AWS.",
      },
      {
        title: "Cloud Security Engineer",
        companyName: "Canonical",
        location: "Anywhere",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Senior",
      },
    ];
    const ordered = interleaveHomeAndRemote(jobs, "GH", "Cloud Security").map((j) => j.title);
    expect(ordered[0]).toBe("Cloud Security Engineer");
    expect(ordered[1]).toBe("Staff Platform Engineer");
    expect(ordered.slice(0, 2)).not.toContain("Sales Executive");
    expect(ordered.slice(0, 2)).not.toContain("Endpoint Engineer");
    expect(ordered.slice(0, 2)).not.toContain("ALX Data Scientist");
    expect(ordered.slice(0, 2)).not.toContain("Apparel Sourcing Manager");
    expect(ordered).toContain("Sales Executive");
    expect(ordered).toContain("Endpoint Engineer");
    expect(ordered.indexOf("Sales Executive")).toBeGreaterThan(
      ordered.indexOf("Staff Platform Engineer"),
    );
  });
});

describe("asPlainText / coerceFeedJob", () => {
  it("joins Jobicy jobType arrays instead of leaving them as arrays", () => {
    expect(asPlainText(["Full-Time"])).toBe("Full-Time");
    expect(asPlainText(["Full-Time", "Contract"])).toBe("Full-Time, Contract");
    expect(asPlainText(undefined, "Full-time")).toBe("Full-time");
    expect(asPlainText({}, "Unknown Company")).toBe("Unknown Company");
  });

  it("parses salary numbers and ignores junk", () => {
    expect(asFiniteNumber(120000)).toBe(120000);
    expect(asFiniteNumber("90,000")).toBe(90000);
    expect(asFiniteNumber("Competitive")).toBeUndefined();
  });

  it("decodes HTML entities in company names", () => {
    expect(decodeHtmlEntities("hims &#038; hers")).toBe("hims & hers");
  });

  it("coerces a malformed Jobicy-style job so React can render it", () => {
    const coerced = coerceFeedJob({
      id: "jobicy-150137",
      title: "Hypervisor Engineer",
      companyName: "hims &#038; hers",
      location: ["USA", "Canada"],
      country: "GLOBAL",
      workMode: "Remote",
      seniorityLevel: "Mid-Level",
      employmentType: ["Full-Time"],
      description: "<p>Build hypervisors</p>",
      salaryMin: "120000",
      salaryMax: "180000",
    });
    expect(coerced).not.toBeNull();
    expect(typeof coerced!.employmentType).toBe("string");
    expect(coerced!.employmentType).toBe("Full-Time");
    expect(coerced!.companyName).toBe("hims & hers");
    expect(coerced!.location).toBe("USA, Canada");
    expect(coerced!.salaryMin).toBe(120000);
    expect(typeof coerced!.title).toBe("string");
  });

  it("lets filterJobs run when employmentType is an array", () => {
    const jobs = [
      {
        title: "Hypervisor Engineer",
        companyName: "Acme",
        location: "Remote",
        country: "GLOBAL",
        workMode: "Remote",
        seniorityLevel: "Mid-Level",
        employmentType: ["Full-Time"] as unknown as string,
      },
    ];
    expect(() => filterJobs(jobs, { employmentType: "full-time" })).not.toThrow();
    expect(filterJobs(jobs, { employmentType: "full-time" })).toHaveLength(1);
  });
});

describe("emptyBrowseRoleHint", () => {
  it("does not pretend Ghana browse is ranked as Cloud Security when nothing matches", () => {
    const hint = emptyBrowseRoleHint({
      targetRole: "Cloud Security",
      search: "",
      country: "GH",
      hasRoleMatch: false,
    });
    expect(hint.showNoOverlapCta).toBe(true);
    expect(hint.line).toContain("nothing here matches Cloud Security");
    expect(hint.line).toContain("Ghana + remote");
    expect(hint.line).not.toContain("ranked first");

    const copy = emptyBrowseNoOverlapCopy("Cloud Security");
    expect(copy.title).toBe("None of these listings match Cloud Security");
    expect(copy.body).toContain("Search to focus on Cloud Security");
    expect(copy.body).toContain("paste a job");
  });

  it("keeps ranked-first copy when at least one listing was role-boosted", () => {
    const hint = emptyBrowseRoleHint({
      targetRole: "Cloud Security",
      search: "",
      country: "GH",
      hasRoleMatch: true,
    });
    expect(hint.showNoOverlapCta).toBe(false);
    expect(hint.line).toBe("Browsing all roles · Cloud Security ranked first");
  });

  it("hides the hint once the user is searching", () => {
    const hint = emptyBrowseRoleHint({
      targetRole: "Cloud Security",
      search: "Cloud Security",
      country: "GH",
      hasRoleMatch: false,
    });
    expect(hint.line).toBe("");
    expect(hint.showNoOverlapCta).toBe(false);
  });
});

describe("job discovery and alert handoff", () => {
  const ghana: FilterableJob = {
    title: "Cloud Security Engineer",
    companyName: "Acme",
    location: "Accra, Ghana",
    country: "GH",
    workMode: "On-site",
    seniorityLevel: "Mid-Level",
  };
  const remote = (location: string): FilterableJob => ({
    ...ghana, country: "GLOBAL", workMode: "Remote", location,
  });

  it("keeps genuinely worldwide roles but drops short codes and unmapped restricted locations", () => {
    const aroundTheWorld = remote("Worldwide");
    const restricted = [remote("US"), remote("US only"), remote("Remote (US)"), remote("Remote – EU"), remote("Tokyo")];
    expect(filterJobs([ghana, aroundTheWorld, ...restricted], { country: "GH" })).toEqual([ghana, aroundTheWorld]);
    expect(filterJobs(restricted, { country: "REMOTE" })).toEqual(restricted);
  });

  it("does not invent publication dates or advertise expired postings as fresh", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
      const recent = { ...ghana, postedAt: "2026-12-07T15:00:00Z" };
      const expired = { ...recent, expiresAt: "2026-12-08T11:00:00Z" };
      const future = { ...recent, postedAt: "2026-12-09T12:00:00Z" };
      const missing = { ...ghana, postedAt: "" };
      const invalid = { ...ghana, postedAt: "unknown" };
      const old = { ...recent, postedAt: "2026-12-05T12:00:00Z" };
      expect(filterJobs([expired, future, missing, invalid, old, recent], { datePosted: "today" })).toEqual([recent]);
      expect(filterJobs([expired, missing], {})).toEqual([missing]);
      expect(normalizeJobDate(null)).toBe("");
      expect(normalizeJobDate("invalid")).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("orders local feed entries by reported freshness and prefers a fresh or saved duplicate", () => {
    const first = { ...ghana, postedAt: "2026-11-20T11:00:00Z" };
    const latest = { ...ghana, postedAt: "2026-12-07T11:00:00Z" };
    const localOther = { ...latest, title: "Platform Engineer" };
    expect(interleaveHomeAndRemote([first, localOther], "GH")).toEqual([localOther, first]);
    expect(dedupeJobsByTitleAndCompany([first, latest])).toEqual([latest]);
    const saved = { ...first, isSaved: true };
    const differentMarket = { ...latest, country: "NG", location: "Lagos, Nigeria" };
    expect(dedupeJobsByTitleAndCompany([saved, latest, differentMarket])).toEqual([saved, differentMarket]);
  });

  it("preserves the alert's search scope and does not match restricted remote jobs", () => {
    expect(jobMatchesAlertScope(remote("Remote (US)"), { location: "Ghana", workMode: "Remote" })).toBe(false);
    expect(jobMatchesAlertScope(remote("Worldwide"), { location: "GH", workMode: "Remote", seniority: "Mid-Level" })).toBe(true);
    expect(jobMatchesAlertScope(ghana, { location: "Accra, Ghana", workMode: "On-site" })).toBe(true);
    expect(jobMatchesAlertScope(ghana, { location: "Kumasi, Ghana", workMode: "On-site" })).toBe(false);
    expect(jobMatchesAlertScope(ghana, { location: "Ghana", seniority: "Senior" })).toBe(false);
    const alert = new URL(jobAlertHref(ghana), "https://careeros.test");
    expect(alert.pathname).toBe("/alerts");
    expect(Object.fromEntries(alert.searchParams)).toEqual({
      role: "Cloud Security Engineer", location: "Accra, Ghana", workMode: "On-site",
    });
    const jobs = new URL(jobsListHref({ search: ghana.title, location: ghana.location, workMode: ghana.workMode, seniority: ghana.seniorityLevel }), "https://careeros.test");
    expect(Object.fromEntries(jobs.searchParams)).toEqual({
      search: ghana.title, country: "GH", location: ghana.location, workMode: ghana.workMode, seniority: ghana.seniorityLevel,
    });
  });

  it("treats original application links separately from tracker actions", () => {
    expect(jobApplicationHref("#")).toBeNull();
    expect(jobApplicationHref(undefined)).toBeNull();
    expect(jobApplicationHref("data:text/plain,test")).toBeNull();
    expect(jobApplicationHref("https://employer.example/jobs/role")).toBe("https://employer.example/jobs/role");
  });
});
