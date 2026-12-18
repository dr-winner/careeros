"use client";

import { PDFDownloadLink } from "@react-pdf/renderer";
import type { StructuredCV } from "@/app/api/cv-regenerate/route";
import CVPDF from "@/components/cv-pdf";
import type { PackStructuredCv } from "@/lib/application-pack";

function asPdfCv(cv: PackStructuredCv): StructuredCV {
  return {
    name: cv.name,
    email: cv.email ?? "",
    phone: cv.phone ?? "",
    location: cv.location ?? "",
    summary: cv.summary ?? "",
    experience: cv.experience.map((role) => ({
      title: role.title ?? "",
      company: role.company ?? "",
      duration: role.duration ?? "",
      bullets: role.bullets ?? [],
    })),
    education: (cv.education ?? []).map((item) => ({
      degree: item.degree ?? "",
      institution: item.institution ?? "",
      year: item.year ?? "",
    })),
    skills: cv.skills ?? [],
    certifications: cv.certifications ?? [],
  };
}

export default function ApplicationPackPdf({ data }: { data: PackStructuredCv }) {
  return (
    <PDFDownloadLink
      document={<CVPDF data={asPdfCv(data)} />}
      fileName="tailored-cv.pdf"
      className="agent-button"
    >
      {({ loading }) => (loading ? "Preparing PDF…" : "Download CV PDF")}
    </PDFDownloadLink>
  );
}
