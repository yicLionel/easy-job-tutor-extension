export function canAcceptRewrite(candidate, facts) {
  if (!candidate || candidate.eligibility === "blocked") return false;
  const factMap = new Map(facts.map((fact) => [fact.factId, fact]));
  return candidate.factIds.every((factId) => factMap.get(factId)?.status === "confirmed");
}

export function decideRewrite(suggestions, candidateId, decision, facts) {
  return suggestions.map((candidate) => {
    if (candidate.candidateId !== candidateId) return candidate;
    if (decision === "accepted" && !canAcceptRewrite(candidate, facts)) {
      throw new Error("Cannot accept a suggestion that references unconfirmed facts");
    }
    return { ...candidate, userDecision: decision };
  });
}

export function assembleFinalResume(baseText, suggestions) {
  let output = baseText.trim();
  const accepted = suggestions.filter((candidate) => candidate.userDecision === "accepted");
  for (const candidate of accepted) {
    if (candidate.originalText && output.includes(candidate.originalText)) {
      output = output.replace(candidate.originalText, candidate.userEditedText || candidate.suggestedText);
    } else {
      output += `\n\n## 岗位定制补充\n${candidate.userEditedText || candidate.suggestedText}`;
    }
  }
  return output.trim();
}
